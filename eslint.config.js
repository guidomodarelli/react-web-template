import { createEslintConfig } from "@golfo/lint/eslint"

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
]
