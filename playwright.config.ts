import { defineConfig } from "@playwright/test"

const host = "127.0.0.1"
const port = 4179
const baseURL = `http://${host}:${port}`

// «Lo principal primero» fija sus propios viewports (tests/browser/main-screens.ts): corre una sola vez,
// en su proyecto, y no se repite en cada ancho de los proyectos de abajo.
const mainFirstTests = "**/main-first.browser.ts"

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "**/*.browser.ts",
  outputDir: ".data/test/browser",
  use: { baseURL },
  webServer: {
    command: `bun run dev --host ${host} --port ${port} --strictPort`,
    url: baseURL,
  },
  projects: [
    {
      name: "movil-estrecho",
      testIgnore: mainFirstTests,
      use: { viewport: { width: 320, height: 800 } },
    },
    {
      name: "movil",
      testIgnore: mainFirstTests,
      use: { viewport: { width: 360, height: 800 } },
    },
    {
      name: "escritorio",
      testIgnore: mainFirstTests,
      use: { viewport: { width: 1280, height: 800 } },
    },
    { name: "lo-principal-primero", testMatch: mainFirstTests },
  ],
})
