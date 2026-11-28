import landmines from "@interfere/landmines"
import { createEslintConfig } from "@golfo/lint/eslint"
import { harnessLintConfig } from "./scripts/lint/harness-rules.js"

export default [
  {
    ignores: [
      "src/routeTree.gen.ts",
      "worker-configuration.d.ts",
      "dist/**",
      ".wrangler/**",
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
