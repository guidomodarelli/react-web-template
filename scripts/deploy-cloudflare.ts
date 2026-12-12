import { spawnSync } from "node:child_process"
import { parseArgs, styleText } from "node:util"

const targets = new Set(["staging", "production"])
const overriddenVariables = new Set(["CLOUDFLARE_ENV", "NODE_ENV"])

function deploy() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      "dry-run": { type: "boolean" },
      outdir: { type: "string" },
      message: { type: "string", short: "m" },
    },
  })
  const [target] = positionals
  if (values.help) {
    console.log(
      "Uso: bun run deploy <staging|production> [--dry-run] [--outdir <ruta>] [--message <texto>]",
    )
    return
  }
  if (!target || !targets.has(target) || positionals.length !== 1) {
    throw new Error(
      "Elegí staging o production. Usá bun run deploy --help para ver las opciones.",
    )
  }

  // En Windows los nombres de las variables no distinguen mayúsculas de minúsculas.
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (overriddenVariables.has(key.toUpperCase())) delete env[key]
  }
  env.CLOUDFLARE_ENV = target

  const deployOptions: string[] = []
  if (values["dry-run"]) deployOptions.push("--dry-run")
  if (values.outdir) deployOptions.push("--outdir", values.outdir)
  if (values.message) deployOptions.push("--message", values.message)

  const steps = [
    { args: ["run", "setup:check"], env },
    {
      args: ["run", "opennextjs-cloudflare", "build", "--env", target],
      env: { ...env, NODE_ENV: "production" as const },
    },
    {
      args: ["run", "wrangler", "deploy", "--env", target, ...deployOptions],
      // El Worker ya está empaquetado. Evitá que Wrangler delegue otra vez en
      // OpenNext, que carga .env.production aun al desplegar en staging.
      env: { ...env, OPEN_NEXT_DEPLOY: "true" },
    },
  ]
  for (const step of steps) {
    const result = spawnSync(
      process.execPath,
      ["--no-env-file", ...step.args],
      {
        env: step.env,
        stdio: "inherit",
      },
    )
    if (result.error) throw result.error
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1
      return
    }
  }
}

try {
  deploy()
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Falló el despliegue."
  console.error(styleText("red", `Error · ${message}`))
  process.exitCode = 1
}
