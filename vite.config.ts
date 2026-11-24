import { cloudflare } from "@cloudflare/vite-plugin"
import babel from "@rolldown/plugin-babel"
import tailwind from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig(({ command, isPreview }) => ({
  define: {
    __LOCAL_DEV_SERVER__: JSON.stringify(command === "serve" && !isPreview),
  },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwind(),
    tanstackStart(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
}))
