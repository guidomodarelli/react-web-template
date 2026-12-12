import { paint, showProgress, STATUS_SYMBOL } from "../terminal"
import {
  COMMAND,
  EXAMPLE_NAME,
  VERSION,
  equivalentCommand,
  initialOptions,
  parseFlags,
  startCommand,
  type Flags,
} from "./arguments"
import { normalizeOptions, projectPath, type ProjectOptions } from "./contract"
import { checkDestination, createProject } from "./generate"
import { colorEnabled, heading, showPlan, step, TOOL } from "./ui/display"
import { showHelp } from "./ui/help"
import { askOptions, canAsk } from "./ui/wizard"
import { isAgentSession } from "./ui/vendor/prompts/style.mjs"

const EXIT = { failed: 1, usage: 2, interrupted: 130, terminated: 143 } as const
const SIGNAL_CODES = new Map([
  ["SIGINT", EXIT.interrupted],
  ["SIGTERM", EXIT.terminated],
])
const HELP_COMMAND = `${COMMAND} --help`
const args = process.argv.slice(2)
const json = args.includes("--json")
const colored = colorEnabled(process.stderr)

function failure(error: unknown, status: number) {
  const code =
    (error as NodeJS.ErrnoException).code ??
    (status === EXIT.usage ? "invalid_options" : "creation_failed")
  const message =
    error instanceof Error
      ? error.message.replaceAll(/\p{Cc}/gu, " ")
      : "No se pudo crear el proyecto."
  const hint = `${message} Consultá ${HELP_COMMAND}.`
  if (json)
    console.log(
      JSON.stringify({
        ok: false,
        error: { code, message: hint },
        nextCommand: HELP_COMMAND,
      }),
    )
  else console.error(paint(`${STATUS_SYMBOL.error} ${hint}`, "error", colored))
  process.exitCode = SIGNAL_CODES.get(code) ?? status
}

/** Si llega una señal durante la escritura, deja que el generador limpie su directorio antes de salir. */
async function generate(options: ProjectOptions) {
  const controller = new AbortController()
  const interrupt = () =>
    controller.abort(
      Object.assign(new Error("Creación cancelada."), { code: "SIGINT" }),
    )
  const terminate = () =>
    controller.abort(
      Object.assign(new Error("Creación interrumpida por SIGTERM."), {
        code: "SIGTERM",
      }),
    )
  process.on("SIGINT", interrupt)
  process.on("SIGTERM", terminate)
  const stop =
    colored && !json
      ? showProgress("[2/2] Creando el proyecto", process.stderr)
      : undefined
  try {
    return await createProject(options, controller.signal)
  } finally {
    stop?.()
    process.off("SIGINT", interrupt)
    process.off("SIGTERM", terminate)
  }
}

async function run(options: ProjectOptions, flags: Flags) {
  const dryRun = flags["dry-run"] ?? false
  if (!json) step("[1/2] Configuración validada")
  if (dryRun) await checkDestination(options)
  const directory = dryRun ? projectPath(options) : await generate(options)
  const nextCommand = dryRun
    ? equivalentCommand(options, { dryRun: false })
    : startCommand(directory)
  if (json) {
    console.log(
      JSON.stringify({ ok: true, dryRun, options, directory, nextCommand }),
    )
    return
  }
  step(
    dryRun ? "[2/2] Simulación completa, sin cambios" : "[2/2] Proyecto creado",
  )
  console.error(
    paint(
      dryRun ? "Para crearlo" : "Para iniciar la aplicación",
      "success",
      colored,
    ),
  )
  console.error("  " + nextCommand)
  console.log(directory)
}

async function getOptions(flags: Flags) {
  const defaults = initialOptions(flags)
  if (!flags.name && !canAsk(flags))
    throw new Error(
      `Falta --name. Probá ${COMMAND} --name ${EXAMPLE_NAME} --dry-run.`,
    )
  if (!json && !isAgentSession(TOOL))
    console.error(heading({ colored, columns: process.stderr.columns }))
  const dryRun = flags["dry-run"] ?? false
  const options = flags.name
    ? normalizeOptions(defaults)
    : await askOptions(defaults, { fullWizard: args.length === 0, dryRun })
  return options
}

async function main() {
  let status: number = EXIT.usage
  try {
    const flags = parseFlags(args)
    if (flags.help) {
      await showHelp(flags)
      return
    }
    if (flags.version) {
      console.log(
        json ? JSON.stringify({ ok: true, version: VERSION }) : VERSION,
      )
      return
    }
    const options = await getOptions(flags)
    if (!options) {
      console.error("Cancelado. No se creó ningún proyecto.")
      return
    }
    if (flags.name && !json) showPlan(options)
    status = EXIT.failed
    await run(options, flags)
    if (!flags.name) {
      const icon = colored && process.env.NERD_FONT !== "0" ? "\u{F120}" : "$"
      console.error(
        `${icon} Para repetirlo sin preguntas\n  ${equivalentCommand(options, { dryRun: flags["dry-run"] ?? false })}`,
      )
    }
  } catch (error) {
    failure(error, status)
  }
}

await main()
