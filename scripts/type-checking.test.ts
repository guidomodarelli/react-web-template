import { spawnSync } from "node:child_process"
import { rm, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createTemporaryDataDirectory } from "./data-storage"

const CONTRACT =
  "ERROR: cambió el resultado del chequeo de tipos. POR QUÉ: tsrs debe detectar los mismos errores que tsc. CÓMO: ejecutá bun run test scripts/type-checking.test.ts y compará los códigos y ubicaciones de ambos compiladores."

let directory: string
beforeEach(async () => {
  directory = await createTemporaryDataDirectory("type-checking-")
  await writeFile(
    join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        skipLibCheck: true,
      },
    }),
  )
})
afterEach(async () => {
  await rm(directory, { recursive: true })
})

/** Compara archivo, línea, columna y código sin depender del idioma ni del orden de los diagnósticos. */
function checkTypes(command: "check:tsrs" | "check:tsc") {
  const result = spawnSync(
    process.execPath,
    ["run", command, "--pretty", "false", "--project", directory],
    { encoding: "utf8" },
  )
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

describe("equivalencia entre tsrs y TypeScript", () => {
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
    const reference = checkTypes("check:tsc")
    const fast = checkTypes("check:tsrs")
    expect(reference, CONTRACT).toEqual({ status, diagnostics })
    expect(fast, CONTRACT).toEqual(reference)
  })
})
