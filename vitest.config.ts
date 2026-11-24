import { defineConfig } from "vitest/config"

export default defineConfig({
  define: { __LOCAL_DEV_SERVER__: false },
  test: { environment: "jsdom" },
})
