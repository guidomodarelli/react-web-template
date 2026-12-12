import { spawnSync } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { scripts } from "../package.json"
import { createTemporaryDataDirectory } from "./data-storage"

const CONTRACT =
  "ERROR: cambió el resultado del chequeo de tipos. POR QUÉ: los comandos deben generar los tipos y conservar los diagnósticos de referencia. CÓMO: ejecutá bun run test scripts/type-checking.test.ts y revisá typegen y check:tsrs en package.json."

let directory: string
beforeEach(async () => {
  directory = await createTemporaryDataDirectory("type-checking-")
  await writeFile(join(directory, "package.json"), JSON.stringify({ scripts }))
  await writeFile(
    join(directory, "wrangler.jsonc"),
    JSON.stringify({
      name: "test-tsrs",
      compatibility_date: "2026-11-23",
      vars: { GREETING: "hola" },
    }),
  )
  // La página usa tipos que solo existen al correr los dos generadores reales.
  await mkdir(join(directory, "src/app"), { recursive: true })
  await writeFile(
    join(directory, "src/app/page.tsx"),
    `declare const env: CloudflareEnv
export default function Home(props: PageProps<"/">) {
  return env.GREETING
}`,
  )
  await writeFile(
    join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        jsx: "react-jsx",
        module: "ESNext",
        moduleResolution: "bundler",
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        skipLibCheck: true,
      },
      include: [
        "example.ts",
        "src",
        "worker-configuration.d.ts",
        ".next/types/routes.d.ts",
      ],
    }),
  )
})
afterEach(async () => {
  await rm(directory, { recursive: true })
})

/** Compara archivo, línea, columna y código sin depender del idioma ni del orden de los diagnósticos. */
function checkTypes(args: string[]) {
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    encoding: "utf8",
  })
  if (result.error) throw result.error
  const diagnostics = (result.stdout + result.stderr)
    .split("\n")
    .flatMap((line) => {
      const code = line.match(/\bTS\d+(?=:)/u)
      if (!code) return []
      const location = line.match(/^(.+\(\d+,\d+\)):/u)
      return [location ? `${basename(location[1])} ${code[0]}` : code[0]]
    })
    .sort()
  return { status: result.status, diagnostics }
}

describe.each([
  { command: "bun check", args: ["check"] },
  { command: "bun run check:types", args: ["run", "check:types"] },
])("$command con tsrs", ({ args }) => {
  it.each([
    {
      scenario: "acepta código válido",
      source: "const amount: number = 100\namount.toFixed(2)",
      status: 0,
      diagnostics: [],
    },
    {
      scenario:
        "detecta asignaciones, propiedades, valores nulos y argumentos inválidos",
      source: `const amount: number = "100"
const item = { id: 1 }
item.label
function uppercase(name: string | null) {
  return name.toUpperCase()
}
uppercase(42)`,
      status: 2,
      diagnostics: [
        "example.ts(1,7) TS2322",
        "example.ts(3,6) TS2339",
        "example.ts(5,10) TS18047",
        "example.ts(7,11) TS2345",
      ],
    },
  ])("$scenario", async ({ source, status, diagnostics }) => {
    await writeFile(join(directory, "example.ts"), source)
    expect(checkTypes(args), CONTRACT).toEqual({ status, diagnostics })
  })
})
