import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"
import {
  dependencies as templateDependencies,
  devDependencies as templateTools,
  scripts as templateScripts,
} from "../../package.json"
import { createTemporaryDataDirectory } from "../data-storage"
import {
  DEFAULT_FRAMEWORK,
  DEFAULT_TARGET,
  FRAMEWORKS,
  TARGETS,
  type ProjectOptions,
} from "./contract"
import { createProject } from "./generate"

const manifest = z.object({
  scripts: z.record(z.string(), z.string()),
  dependencies: z.record(z.string(), z.string()),
  devDependencies: z.record(z.string(), z.string()),
})
let temporaryDirectory: string
let options: ProjectOptions & { outputDir: string }

beforeEach(async () => {
  temporaryDirectory = await createTemporaryDataDirectory("init-project-")
  options = {
    name: "proyecto",
    framework: DEFAULT_FRAMEWORK,
    target: DEFAULT_TARGET,
    features: [],
    outputDir: join(temporaryDirectory, "destino"),
  }
  await mkdir(options.outputDir)
})
afterEach(async () => {
  await rm(temporaryDirectory, { recursive: true })
})

async function readManifest(directory: string) {
  const content = await readFile(join(directory, "package.json"), "utf8")
  return manifest.parse(JSON.parse(content))
}

async function generatedManifest(input: ProjectOptions) {
  return readManifest(await createProject(input))
}

async function packages(input: ProjectOptions) {
  const { dependencies, devDependencies } = await generatedManifest(input)
  return { ...dependencies, ...devDependencies }
}

describe.each(FRAMEWORKS)("instrucciones para agentes de %s", (framework) => {
  it.each(TARGETS)(
    "incluye las reglas de simplificación en %s",
    async (target) => {
      const directory = await createProject({ ...options, framework, target })
      const instructions = await readFile(join(directory, "AGENTS.md"), "utf8")
      const diagnostic =
        "ERROR: el proyecto generado perdió la regla de simplificación. POR QUÉ: Claude y Codex deben advertir sobre la sobreingeniería antes de implementar. CÓMO: revisá projectDocs y los archivos compartidos de scripts/create-project."
      expect(instructions, diagnostic).toContain("golfo-kit:kiss")
      expect(instructions, diagnostic).toContain(
        "golfo-frontend:ui-simplification",
      )
      expect(instructions, diagnostic).toContain("sobreingeniería")
      const claude = await readFile(join(directory, "CLAUDE.md"), "utf8")
      expect(claude.trim(), diagnostic).toBe("@AGENTS.md")
    },
  )
})

describe.each(FRAMEWORKS)("preset de interfaz de %s", (framework) => {
  it.each(TARGETS)("usa UI SDK de Vercel con Nova en %s", async (target) => {
    const directory = await createProject({ ...options, framework, target })
    const config = await readFile(join(directory, "components.json"), "utf8")
    const { dependencies } = await readManifest(directory)
    expect(
      JSON.parse(config),
      "ERROR: components.json no selecciona el preset de interfaz esperado. POR QUÉ: el registro ReUI elige la implementación a partir del estilo. CÓMO: configurá ui-sdk-nova en el components.json de la plantilla y revisá scripts/create-project/base.ts.",
    ).toMatchObject({
      style: "ui-sdk-nova",
      rsc: framework === "next",
      registries: {
        "@reui": "https://reui.io/r/{style}/{name}.json",
      },
    })
    expect(
      dependencies,
      "ERROR: faltan dependencias de los componentes de interfaz en el manifiesto generado. POR QUÉ: shadcn puede copiar componentes que usan UI SDK y Lucide sin agregarlos. CÓMO: heredá ambas versiones de package.json en scripts/create-project/base.ts.",
    ).toMatchObject({
      "@ui-sdk/core": templateDependencies["@ui-sdk/core"],
      "@ui-sdk/react": templateDependencies["@ui-sdk/react"],
      "lucide-react": templateDependencies["lucide-react"],
    })
  })
})

describe("React Compiler según el framework", () => {
  it.each(TARGETS)(
    "activa Oxc nativo en TanStack Start para %s",
    async (target) => {
      const directory = await createProject({
        ...options,
        framework: "tanstack",
        target,
      })
      const { devDependencies } = await readManifest(directory)
      const diagnostic =
        "ERROR: TanStack Start no usa React Compiler nativo. POR QUÉ: Vite necesita oxc-transform-react para compilar React sin Babel. CÓMO: revisá el preset scripts/create-project/frameworks/tanstack.ts."
      expect(devDependencies, diagnostic).toHaveProperty("oxc-transform-react")
      expect(devDependencies, diagnostic).not.toHaveProperty(
        "babel-plugin-react-compiler",
      )
      expect(devDependencies, diagnostic).not.toHaveProperty(
        "@rolldown/plugin-babel",
      )
    },
  )

  it.each(TARGETS)(
    "activa la integración de Next.js para %s",
    async (target) => {
      const directory = await createProject({
        ...options,
        framework: "next",
        target,
      })
      const { devDependencies } = await readManifest(directory)
      const { default: config } = await import(
        join(directory, "next.config.ts")
      )
      const diagnostic =
        "ERROR: Next.js no usa su integración de React Compiler. POR QUÉ: Next necesita babel-plugin-react-compiler al activar reactCompiler. CÓMO: revisá el preset scripts/create-project/frameworks/next.ts."
      expect(devDependencies, diagnostic).toHaveProperty(
        "babel-plugin-react-compiler",
      )
      expect(devDependencies, diagnostic).not.toHaveProperty(
        "oxc-transform-react",
      )
      expect(config, diagnostic).toHaveProperty("reactCompiler", true)
    },
  )
})

describe.each(FRAMEWORKS)("chequeos de tipos de %s", (framework) => {
  it.each(TARGETS)(
    "verifica los tipos con tsrs y mantiene la API de TypeScript para el lint en %s",
    async (target) => {
      const project = await generatedManifest({ ...options, framework, target })
      expect(
        project,
        "ERROR: faltan herramientas o comandos de tipos en la aplicación generada. POR QUÉ: el chequeo usa tsrs y el lint necesita la API de TypeScript. CÓMO: revisá scripts/create-project/base.ts y ejecutá bun run test scripts/create-project/generate.test.ts.",
      ).toMatchObject({
        devDependencies: {
          tsrs: templateTools.tsrs,
          typescript: templateTools.typescript,
        },
        scripts: {
          check: templateScripts.check,
          "check:types": templateScripts["check:types"],
          "check:tsrs": templateScripts["check:tsrs"],
        },
      })
    },
  )
})

describe("generación aislada", () => {
  it("crea TanStack Start para Workers sin Next ni módulos opcionales por defecto", async () => {
    const installed = await packages(options)
    expect(installed).toHaveProperty("@tanstack/react-start")
    expect(installed).toHaveProperty("@cloudflare/vite-plugin")
    expect(Object.keys(installed)).not.toContain("next")
    expect(Object.keys(installed)).not.toContain("files-sdk")
    expect(Object.keys(installed)).not.toContain("better-auth")
    expect(Object.keys(installed)).not.toContain("drizzle-orm")
  })
  it("genera Next 16.5 en Vercel con base para auth sin el adaptador de Workers", async () => {
    const installed = await packages({
      ...options,
      framework: "next",
      target: "vercel",
      features: ["auth"],
    })
    expect(installed.next).toMatch(/^16\.5\./u)
    expect(installed).toHaveProperty("better-auth")
    expect(installed).toHaveProperty("drizzle-orm")
    expect(Object.keys(installed)).not.toContain("@tanstack/react-start")
    expect(Object.keys(installed)).not.toContain("@opennextjs/cloudflare")
    expect(Object.keys(installed)).not.toContain("wrangler")
  })
  it.each([
    "../otro",
    "/fuera",
    "AUX",
    "nul",
    "espacio final ",
    "nombre\n",
    "-flag",
  ])("rechaza el nombre %j antes de crear nada", async (name) => {
    await expect(createProject({ ...options, name })).rejects.toThrow("--name")
    expect(await readdir(options.outputDir)).toEqual([])
  })
  it("rechaza tres guiones consecutivos en un nombre de Vercel", async () => {
    await expect(
      createProject({ ...options, name: "mi---sitio", target: "vercel" }),
    ).rejects.toThrow("--name")
  })
  it("conserva intactos los archivos que ya existen", async () => {
    const directory = join(options.outputDir, options.name)
    await mkdir(directory)
    const original = join(directory, "package.json")
    await writeFile(original, "contenido original")
    await expect(createProject(options)).rejects.toMatchObject({
      code: "EEXIST",
    })
    expect(await readFile(original, "utf8")).toBe("contenido original")
    expect(await readdir(directory)).toEqual(["package.json"])
  })
  it("dos procesos que eligen la misma carpeta solo pueden crear un proyecto", async () => {
    const results = await Promise.allSettled([
      createProject(options),
      createProject(options),
    ])
    expect(results.map((result) => result.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await readdir(join(options.outputDir, options.name))).toContain(
      "package.json",
    )
  })
  it("una cancelación previa no deja una carpeta incompleta", async () => {
    const cancellation = new Error("Cancelación de la prueba")
    await expect(
      createProject(options, AbortSignal.abort(cancellation)),
    ).rejects.toBe(cancellation)
    expect(await readdir(options.outputDir)).toEqual([])
  })
})
