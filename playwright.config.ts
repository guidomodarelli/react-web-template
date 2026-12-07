import { defineConfig } from "@playwright/test"

const host = "127.0.0.1"
const port = 4179
const baseURL = `http://${host}:${port}`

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
    { name: "movil-estrecho", use: { viewport: { width: 320, height: 800 } } },
    { name: "movil", use: { viewport: { width: 360, height: 800 } } },
    { name: "escritorio", use: { viewport: { width: 1280, height: 800 } } },
  ],
})
