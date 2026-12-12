import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, describe, expect, it } from "vitest"
import { createTemporaryDataDirectory } from "../data-storage"
import { heading } from "./ui/display"

const directory = await createTemporaryDataDirectory("init-cli-")
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url))
const EXIT_USAGE = 2
const INPUT_TIMEOUT_MS = 5000
const NARROW_COLUMNS = 40
const ESCAPE = "\u001b"
const CONTRACT =
  "ERROR: salida inesperada de init:app. POR QUÉ: el asistente y los scripts deben producir el mismo proyecto. CÓMO: repetí el caso con bun run test scripts/create-project/cli.test.ts."

afterAll(async () => {
  await rm(directory, { recursive: true })
})

function invoke(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: directory,
    env: { ...process.env, NO_COLOR: "1", COLUMNS: String(NARROW_COLUMNS) },
    encoding: "utf8",
    timeout: INPUT_TIMEOUT_MS,
  })
}

describe("inicializador sin terminal", () => {
  it("selecciona TanStack Start y Cloudflare por defecto sin crear archivos al simular", () => {
    const result = invoke("--name", "muestra", "--dry-run", "--json")
    expect(result.status, CONTRACT).toBe(0)
    expect(result.stderr, CONTRACT).toBe("")
    expect(JSON.parse(result.stdout), CONTRACT).toMatchObject({
      ok: true,
      dryRun: true,
      options: {
        name: "muestra",
        framework: "tanstack",
        target: "cloudflare",
        features: [],
      },
      directory: join(directory, "muestra"),
    })
    expect(existsSync(join(directory, "muestra")), CONTRACT).toBe(false)
  })

  it("combina módulos repetidos y muestra las dependencias en el comando de creación", () => {
    const result = invoke(
      "--name=tienda",
      "--framework",
      "next",
      "--target",
      "vercel",
      "--features",
      "auth,pwa",
      "--features",
      "pwa",
      "-n",
      "--json",
    )
    expect(result.status, CONTRACT).toBe(0)
    expect(JSON.parse(result.stdout), CONTRACT).toMatchObject({
      ok: true,
      options: {
        framework: "next",
        target: "vercel",
        features: ["auth", "database", "pwa"],
      },
      nextCommand: expect.stringContaining("--features auth,database,pwa"),
    })
  })

  it.each([
    { args: [], flag: "--name" },
    { args: ["--no-input"], flag: "--name" },
    {
      args: ["--name", "valido", "--framework", "desconocido"],
      flag: "--framework",
    },
    { args: ["--target", "vercel", "--features", "r2"], flag: "--target" },
    { args: ["--name", "duplicado", "--name", "otro"], flag: "--name" },
    { args: ["--fra", "next"], flag: "--fra" },
  ])(
    "rechaza $args sin esperar entrada ni ensuciar stdout",
    ({ args, flag }) => {
      const result = invoke(...args)
      expect(result.status, CONTRACT).toBe(EXIT_USAGE)
      expect(result.stdout, CONTRACT).toBe("")
      expect(result.stderr, CONTRACT).toContain(flag)
      expect(result.stderr, CONTRACT).not.toContain(ESCAPE)
    },
  )

  it("da un documento JSON también ante un error y nunca reemplaza una carpeta existente", () => {
    const creation = invoke("--name", "ejemplo", "--features", "none")
    expect(creation.status, CONTRACT).toBe(0)
    expect(creation.stdout.trim(), CONTRACT).toBe(join(directory, "ejemplo"))
    const repeated = invoke("--name", "ejemplo", "--json")
    expect(repeated.status, CONTRACT).toBe(1)
    expect(JSON.parse(repeated.stdout), CONTRACT).toMatchObject({
      ok: false,
      error: { code: "EEXIST" },
      nextCommand: "bun run init:app --help",
    })
  })

  it("da ayuda plana completa a 40 columnas", () => {
    const help = invoke("--help")
    expect(help.status, CONTRACT).toBe(0)
    expect(help.stdout, CONTRACT).toContain("--features")
    expect(help.stdout, CONTRACT).not.toContain(ESCAPE)
    const widths = help.stdout.split("\n").map((line) => line.length)
    expect(Math.max(...widths), CONTRACT).toBeLessThanOrEqual(NARROW_COLUMNS)
  })
})

it("destaca el título en una terminal con color", () => {
  const banner = heading({ colored: true, columns: NARROW_COLUMNS })
  expect(banner, CONTRACT).toContain(ESCAPE)
  expect(banner, CONTRACT).toContain("Creá un proyecto React")
})
