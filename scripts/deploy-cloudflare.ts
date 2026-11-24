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

  // Windows treats environment names case-insensitively.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !overriddenVariables.has(key.toUpperCase()),
    ),
  )
  env.CLOUDFLARE_ENV = target

  const deployOptions: string[] = []
  if (values["dry-run"]) deployOptions.push("--dry-run")
  if (values.outdir) deployOptions.push("--outdir", values.outdir)
  if (values.message) deployOptions.push("--message", values.message)

  const steps = [
    ["run", "setup:check"],
    ["run", "build"],
    ["run", "wrangler", "deploy", ...deployOptions],
  ]
  for (const args of steps) {
    const result = spawnSync(process.execPath, ["--no-env-file", ...args], {
      env: args[1] === "build" ? { ...env, NODE_ENV: "production" } : env,
      stdio: "inherit",
    })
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
