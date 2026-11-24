import { spawnSync } from "node:child_process"

const targets = new Set(["staging", "production"])
const overriddenVariables = new Set(["CLOUDFLARE_ENV", "NODE_ENV"])

function deploy() {
  const [target, ...options] = process.argv.slice(2)
  if (target === "--help" || target === "-h") {
    console.log("Uso: bun run deploy <staging|production> [--dry-run]")
    return
  }
  if (
    !target ||
    !targets.has(target) ||
    options.some((option) => option !== "--dry-run")
  ) {
    console.error(
      "Elegí staging o production. Usá bun run deploy --help para ver las opciones.",
    )
    process.exitCode = 1
    return
  }

  // Windows treats environment names case-insensitively. Drop inherited variants before assigning the target.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !overriddenVariables.has(key.toUpperCase()),
    ),
  )
  env.CLOUDFLARE_ENV = target
  env.NODE_ENV = "production"

  const steps = [
    ["run", "setup:check"],
    ["run", "build"],
    ["run", "wrangler", "deploy", ...options],
  ]
  for (const args of steps) {
    const result = spawnSync(process.execPath, args, { env, stdio: "inherit" })
    if (result.status !== 0) {
      if (result.error)
        console.error(
          `No se pudo ejecutar bun ${args.join(" ")}: ${result.error.message}`,
        )
      process.exitCode = result.status ?? 1
      return
    }
  }
}

deploy()
