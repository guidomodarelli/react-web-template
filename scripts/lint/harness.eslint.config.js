// Solo las reglas del harness, para correrlas rápido en CI sin el resto del lint.
// Toma del preset únicamente cómo leer cada archivo (TypeScript y JSX), sin sus reglas.
import { fileURLToPath } from "node:url"
import { createEslintConfig } from "@golfo/lint/eslint"
import { harnessLintConfig } from "./harness-rules.js"

const parsing = createEslintConfig({
  tsconfigRootDir: fileURLToPath(new URL("../..", import.meta.url)),
  linter: "bun",
  react: true,
  typeChecked: false,
})
  .filter((config) => config.languageOptions)
  .map(({ files, languageOptions }) => ({
    ...(files && { files }),
    languageOptions,
  }))

export default [
  {
    ignores: [
      "src/routeTree.gen.ts",
      "worker-configuration.d.ts",
      "dist/**",
      ".wrangler/**",
      "node_modules/**",
    ],
  },
  ...parsing,
  ...harnessLintConfig,
]
