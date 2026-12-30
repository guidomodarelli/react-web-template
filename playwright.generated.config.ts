import { defineConfig } from "@playwright/test"
import { z } from "zod"
import { FRAMEWORKS, TARGETS } from "./scripts/create-project/contract"

const settings = z.object({
  APP_DIRECTORY: z.string().min(1),
  APP_FRAMEWORK: z.enum(FRAMEWORKS),
  APP_TARGET: z.enum(TARGETS),
})

// Knip lee la configuración sin ejecutar pruebas ni generar un proyecto.
const project =
  process.env.APP_DIRECTORY === undefined
    ? undefined
    : settings.parse(process.env)
const host = "127.0.0.1"
const port = "4196"
const baseURL = `http://${host}:${port}`

/** Nitro usa HOST y PORT. Vite y Next aceptan el puerto por argumento. */
function previewCommand(project: z.infer<typeof settings>) {
  if (project.APP_FRAMEWORK === "next") return `bun run preview --port ${port}`
  if (project.APP_TARGET === "cloudflare")
    return `bun run preview --host ${host} --port ${port}`
  return "bun run preview"
}

export default defineConfig({
  testDir: "./tests/generated",
  testMatch: "**/*.browser.ts",
  grepInvert: project?.APP_FRAMEWORK === "next" ? /@oxc/u : undefined,
  outputDir: ".data/test/generated",
  use: { baseURL },
  webServer: project && {
    cwd: project.APP_DIRECTORY,
    command: previewCommand(project),
    env: { HOST: host, PORT: port },
    url: baseURL,
  },
  projects: [
    { name: "móvil", use: { viewport: { width: 390, height: 844 } } },
    { name: "escritorio", use: { viewport: { width: 1440, height: 900 } } },
  ],
})
