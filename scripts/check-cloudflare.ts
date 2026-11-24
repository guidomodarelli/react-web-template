import { spawnSync } from "node:child_process"
import { styleText } from "node:util"
import { loadEnv } from "vite"
import { unstable_readConfig } from "wrangler"

const CONFIG_PATH = "wrangler.jsonc"
const PLACEHOLDER_WORKER = "react-web-template"
const PLACEHOLDER_BUCKET_PREFIX = "replace-with-your-"
const STORAGE_BINDING = "UPLOADS"

function checkDeployment() {
  const cloudflare = loadEnv("production", process.cwd(), "CLOUDFLARE_")
  const environment = cloudflare.CLOUDFLARE_ENV || undefined
  const configPath =
    cloudflare.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH || CONFIG_PATH
  const target = environment ? `env.${environment}` : "principal"
  console.log(styleText("cyan", `Cloudflare · ${target}`))
  console.log("[1/2] Verificar nombre y binding R2")

  const config = unstable_readConfig({ config: configPath, env: environment })
  const uploads = config.r2_buckets.find(
    ({ binding }) => binding === STORAGE_BINDING,
  )

  if (
    !config.name ||
    config.name === PLACEHOLDER_WORKER ||
    config.name.startsWith(`${PLACEHOLDER_WORKER}-`)
  ) {
    throw new Error(
      `Configurá el nombre del Worker en ${configPath} (${target}).`,
    )
  }
  if (
    !uploads?.bucket_name ||
    uploads.bucket_name.startsWith(PLACEHOLDER_BUCKET_PREFIX)
  ) {
    throw new Error(
      `Configurá el bucket de ${STORAGE_BINDING} en ${configPath} (${target}).`,
    )
  }
  console.log(
    styleText("green", `OK · ${config.name} → ${uploads.bucket_name}`),
  )

  console.log("[2/2] Regenerar tipos de Cloudflare")
  const args = ["run", "cf:types", "--config", configPath]
  if (environment) args.push("--env", environment)
  const types = spawnSync(process.execPath, args, { stdio: "inherit" })
  if (types.status !== 0) {
    throw new Error(
      "Falló la generación de tipos. Revisá el diagnóstico de Wrangler.",
      { cause: types.error },
    )
  }
  console.log(
    styleText("green", "OK · Configuración local lista para desplegar."),
  )
}

try {
  checkDeployment()
} catch (error) {
  const message =
    error instanceof Error
      ? error.message
      : "Falló la validación de Cloudflare."
  console.error(styleText("red", `Error · ${message}`))
  process.exitCode = 1
}
