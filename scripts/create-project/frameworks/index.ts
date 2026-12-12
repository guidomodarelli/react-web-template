import { readFileSync } from "node:fs"
import { devDependencies } from "../../../package.json"
import tsconfig from "../../../tsconfig.json"
import type { Preset, ProjectOptions } from "../contract"
import { nextPreset } from "./next"
import { tanstackPreset } from "./tanstack"

const VERCEL_DEPLOY = "bunx vercel@69.1.0 deploy"
const CLOUDFLARE_COMPATIBILITY_DATE = "2026-11-23"

/** Comparte con la plantilla la configuración estricta y el alias de TypeScript. */
function typescriptConfig({ framework, target }: ProjectOptions) {
  const next = framework === "next"
  return (
    JSON.stringify(
      {
        compilerOptions: {
          ...tsconfig.compilerOptions,
          types: next
            ? ["node"]
            : ["node", "vite/client", "@tanstack/react-start"],
          plugins: next ? tsconfig.compilerOptions.plugins : undefined,
        },
        include: [
          "src",
          "*.ts",
          "tests",
          ...(target === "cloudflare" ? ["worker-configuration.d.ts"] : []),
          ...(next
            ? [
                "next-env.d.ts",
                ".next/types/**/*.ts",
                ".next/dev/types/**/*.ts",
              ]
            : []),
        ],
        exclude: ["node_modules"],
      },
      null,
      2,
    ) + "\n"
  )
}

/** Agrega el adaptador del destino, sin publicar ni crear recursos remotos. */
function deploymentPreset({
  framework,
  target,
  name,
  features,
}: ProjectOptions): Preset {
  const next = framework === "next"
  if (target === "vercel") {
    return {
      files: {
        "vercel.json":
          JSON.stringify(
            {
              $schema: "https://openapi.vercel.sh/vercel.json",
              framework: next ? "nextjs" : "tanstack-start",
            },
            null,
            2,
          ) + "\n",
      },
      scripts: { deploy: VERCEL_DEPLOY },
    }
  }
  const config = {
    $schema: "./node_modules/wrangler/config-schema.json",
    name,
    main: next ? ".open-next/worker.js" : "@tanstack/react-start/server-entry",
    compatibility_date: CLOUDFLARE_COMPATIBILITY_DATE,
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    assets: next
      ? { directory: ".open-next/assets", binding: "ASSETS" }
      : undefined,
    r2_buckets: features.includes("r2")
      ? [{ binding: "UPLOADS", bucket_name: name + "-uploads" }]
      : undefined,
  }
  return {
    files: {
      "wrangler.jsonc": JSON.stringify(config, null, 2) + "\n",
      "src/server/cloudflare.d.ts": readFileSync(
        new URL("../../../src/server/cloudflare.d.ts", import.meta.url),
        "utf8",
      ),
    },
    devDependencies: {
      wrangler: devDependencies.wrangler,
      "@cloudflare/workers-types": devDependencies["@cloudflare/workers-types"],
    },
    scripts: {
      "cf:types":
        "wrangler types --env-interface CloudflareEnv --include-runtime false",
      deploy:
        "bun run build && " +
        (next ? "opennextjs-cloudflare deploy" : "wrangler deploy"),
    },
  }
}

/** Combina solo los archivos, dependencias y comandos del framework y el destino elegidos. */
export function frameworkPreset(options: ProjectOptions): Preset {
  const framework =
    options.framework === "tanstack"
      ? tanstackPreset(options)
      : nextPreset(options)
  const deployment = deploymentPreset(options)
  const typegen =
    options.framework === "tanstack" ? "tsr generate" : "next typegen"
  return {
    files: {
      ...framework.files,
      ...deployment.files,
      "tsconfig.json": typescriptConfig(options),
    },
    dependencies: framework.dependencies,
    devDependencies: {
      ...framework.devDependencies,
      ...deployment.devDependencies,
    },
    scripts: {
      ...framework.scripts,
      ...deployment.scripts,
      typegen:
        options.target === "cloudflare"
          ? "bun run cf:types && " + typegen
          : typegen,
      check: "bun run typegen && tsc --noEmit",
    },
  }
}
