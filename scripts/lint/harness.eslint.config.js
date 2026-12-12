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
      "next-env.d.ts",
      ".next/**",
      ".open-next/**",
      "worker-configuration.d.ts",
      "dist/**",
      ".wrangler/**",
      "node_modules/**",
      // Datos locales fuera de Git: el escaneo del repositorio en check:review-findings corre a la vez que las
      // pruebas que dejan muestras con errores en .data/tmp. Las muestras se siguen linteando, porque ese lint
      // corre con su propia carpeta como directorio de trabajo y para él no están bajo .data.
      ".data/**",
    ],
  },
  ...parsing,
  ...harnessLintConfig,
]
