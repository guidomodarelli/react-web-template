import landmines from "@interfere/landmines"
import { createEslintConfig } from "@golfo/lint/eslint"
import { harnessLintConfig } from "./scripts/lint/harness-rules.js"

export default [
  {
    ignores: [
      "scripts/create-project/ui/vendor/prompts/**",
      "src/routeTree.gen.ts",
      ".output/**",
      ".vercel/**",
      "next-env.d.ts",
      ".next/**",
      ".open-next/**",
      "worker-configuration.d.ts",
      "dist/**",
      ".wrangler/**",
      // Datos locales fuera de Git: las muestras temporales que lintean los tests y check:review-findings
      // viven en .data/tmp mientras corren, a la vez que el lint del repositorio en check:pre-push.
      ".data/**",
    ],
  },
  ...createEslintConfig({
    tsconfigRootDir: import.meta.dirname,
    linter: "bun",
    react: true,
    vitest: true,
  }),
  {
    files: ["**/*.test.{ts,tsx}"],
    plugins: { landmines },
    rules: {
      "landmines/no-conditional-expect": "error",
      "landmines/no-fixed-sleep": "error",
      "landmines/no-flake-masking": "error",
    },
  },
  // Hallazgos de revisión promovidos y límites de la arquitectura: ver «Promoción de hallazgos de revisión» en AGENTS.md.
  ...harnessLintConfig,
]
