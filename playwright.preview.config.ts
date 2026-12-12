import { defineConfig } from "@playwright/test"

const port = 4180
const baseURL = `http://127.0.0.1:${port}`

/** Sirve el Worker ya compilado con bindings locales de Wrangler, sin desplegarlo. */
export default defineConfig({
  testDir: "./tests/preview",
  testMatch: "**/*.browser.ts",
  outputDir: ".data/test/preview",
  use: { baseURL },
  webServer: {
    command: `bun run preview --port ${port}`,
    url: baseURL,
  },
})
