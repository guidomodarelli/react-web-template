import { createInterface } from "node:readline/promises"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import {
  ageInHours,
  BYTES_PER_MB,
  DATA_DIRECTORY,
  DEFAULT_STALE_HOURS,
  formatBytes,
  formatEntryRow,
  hoursToMs,
  readDataLimitMb,
  PERSISTENT_DATA_ENTRIES,
  removeDataEntries,
  scanDataDirectory,
  TEMPORARY_DATA_DIRECTORY,
  type DataEntry,
  type DataRemoval,
  type DataScan,
} from "./data-storage"
import { canPromptPerson, color } from "./terminal"

const VERSION = "1.0.0"
const EXIT = { ok: 0, failed: 1, usage: 2, cancelled: 130 } as const
const COMMAND = "bun run data:clean"
const MAX_ECHOED_VALUE_LENGTH = 20

const HELP = `Limpieza de .data

Lista y borra los datos temporales y los restos sin uso de ${DATA_DIRECTORY}/. Nunca toca
lo persistente (${PERSISTENT_DATA_ENTRIES.map((entry) => `${DATA_DIRECTORY}/${entry}`).join(", ")}) ni lo que tenga un proceso activo o un bloqueo.

Uso
  ${COMMAND} [-- opciones]

Ejemplos
  ${COMMAND}                    Lista lo que borraría y pregunta antes de borrar
  ${COMMAND} -- --yes           Borra sin preguntar
  ${COMMAND} -- --json          Informe para scripts y agentes, sin borrar

Opciones
  -n, --dry-run               Solo lista lo que borraría (default sin terminal)
  -y, --yes                   Borra sin preguntar
      --json                  Un documento JSON en stdout; borra solo con --yes
      --older-than <horas>    Antigüedad mínima para borrar (default ${String(DEFAULT_STALE_HOURS)}; 0 incluye lo reciente)
      --project <ruta>        Proyecto que contiene ${DATA_DIRECTORY}/ (default: el directorio actual)
      --no-input              No pregunta; sin --yes solo lista
  -h, --help                  Muestra esta ayuda
  -V, --version               Muestra la versión

Sin opciones, con terminal, pregunta antes de borrar. Sin terminal, en CI o bajo un agente,
solo lista salvo que pases --yes.

Códigos de salida
  0                           Terminó (o no había nada para borrar)
  1                           No se pudo leer ${DATA_DIRECTORY}/ o borrar alguna entrada
  2                           Opción inválida
  130                         Cancelado; no se borró nada
`

/** Caracteres que ningún shell interpreta. La barra invertida no está: bash la toma como escape. */
const SHELL_SAFE_ARGUMENT = /^[\w@%+=:,./-]+$/

/** Cita un argumento con comillas simples, que respetan bash, zsh y PowerShell. Lo seguro queda igual. */
function quoteShellArgument(value: string) {
  if (SHELL_SAFE_ARGUMENT.test(value)) return value
  return `'${value.replaceAll("'", "'\\''")}'`
}

/**
 * Comando que borra lo que listó esta corrida. Conserva `--project` y un `--older-than` distinto del default, así
 * seguir la sugerencia nunca borra en otro proyecto ni con otro umbral que el revisado.
 */
function buildRemovalCommand(options: CleanOptions) {
  const parts = [COMMAND, "--"]
  if (options.explicitProject)
    parts.push("--project", quoteShellArgument(options.projectDirectory))
  if (options.olderThanHours !== DEFAULT_STALE_HOURS)
    parts.push("--older-than", String(options.olderThanHours))
  parts.push("--yes")
  return parts.join(" ")
}

interface CleanOptions {
  dryRun: boolean
  yes: boolean
  json: boolean
  noInput: boolean
  olderThanHours: number
  projectDirectory: string
  /** Si se pasó `--project`, para que los comandos sugeridos apunten al mismo proyecto. */
  explicitProject: boolean
}

class UsageError extends Error {}

function parseOptions(argv: string[]): CleanOptions | "help" | "version" {
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        "dry-run": { type: "boolean", short: "n" },
        yes: { type: "boolean", short: "y" },
        json: { type: "boolean" },
        "no-input": { type: "boolean" },
        "older-than": { type: "string" },
        project: { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "V" },
      },
    })
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : "Opción inválida.",
      { cause: error },
    )
  }
  const { values } = parsed
  if (values.help) return "help"
  if (values.version) return "version"
  if (values["dry-run"] && values.yes)
    throw new UsageError("--dry-run y --yes no se pueden combinar.")
  const olderThanText = values["older-than"] ?? String(DEFAULT_STALE_HOURS)
  const olderThanHours = Number(olderThanText)
  if (
    olderThanText.trim() === "" ||
    !Number.isFinite(olderThanHours) ||
    olderThanHours < 0
  ) {
    throw new UsageError(
      `--older-than espera horas mayores o iguales a 0; recibió «${olderThanText.slice(0, MAX_ECHOED_VALUE_LENGTH)}».`,
    )
  }
  return {
    dryRun: values["dry-run"] ?? false,
    yes: values.yes ?? false,
    json: values.json ?? false,
    noInput: values["no-input"] ?? false,
    olderThanHours,
    projectDirectory: resolve(values.project ?? process.cwd()),
    explicitProject: values.project !== undefined,
  }
}

function canPrompt(options: CleanOptions) {
  return canPromptPerson() && !options.noInput && !options.json
}

const sumBytes = (entries: DataEntry[]) =>
  entries.reduce((total, entry) => total + entry.sizeBytes, 0)

function printSection(
  title: string,
  style: "warning" | "success",
  entries: DataEntry[],
  nowMs: number,
) {
  if (entries.length === 0) return
  console.log(
    color(
      `${title} (${String(entries.length)}, ${formatBytes(sumBytes(entries))})`,
      style,
    ),
  )
  for (const entry of entries)
    console.log(
      formatEntryRow(entry, {
        nowMs,
        note: color("· " + (entry.inUse ?? entry.reason), "muted"),
      }),
    )
}

type Decision = "remove" | "list" | "cancelled" | "declined"

async function confirmRemoval(count: number, bytes: number): Promise<Decision> {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stderr,
  })
  const cancelled = new Promise<"cancelled">((resolveCancel) =>
    prompt.once("SIGINT", () => resolveCancel("cancelled")),
  )
  try {
    for (;;) {
      const answer = await Promise.race([
        prompt.question(
          `¿Borrar ${String(count)} entradas (${formatBytes(bytes)})? [s/N] `,
        ),
        cancelled,
      ])
      if (answer === "cancelled") return "cancelled"
      const normalized = answer.trim().toLowerCase()
      if (["", "n", "no"].includes(normalized)) return "declined"
      if (["s", "si", "sí", "y", "yes"].includes(normalized)) return "remove"
    }
  } finally {
    prompt.close()
  }
}

function errorCode(error: unknown) {
  return error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
    ? error.code
    : "unknown"
}

interface CleanupPlan {
  scan: DataScan
  discardable: DataEntry[]
  kept: DataEntry[]
  limitMb: number
  nowMs: number
}

const EMPTY_REMOVAL: DataRemoval = { removed: [], skipped: [], failures: [] }

/** Muestra el informe a una persona y, si se puede preguntar, pide confirmación antes de borrar. */
async function presentPlan(
  plan: CleanupPlan,
  options: CleanOptions,
): Promise<Decision> {
  const { scan, discardable, kept, limitMb, nowMs } = plan
  const limit = limitMb === 0 ? "" : ` (límite ${String(limitMb)} MB)`
  console.log(color("Limpieza de .data", "heading"))
  console.log(
    color(
      `${scan.dataDirectory} · ${formatBytes(scan.totalBytes)} en total, ${formatBytes(scan.managedBytes)} fuera de lo persistente${limit}`,
      "muted",
    ),
  )
  if (!scan.exists) {
    console.log(color("✓ No hay carpeta .data. Nada para limpiar.", "success"))
    return "list"
  }
  printSection("Para borrar", "warning", discardable, nowMs)
  printSection("Se conservan", "success", kept, nowMs)
  if (discardable.length === 0) {
    console.log(
      color(
        `✓ Nada para borrar. Lo temporal va en ${DATA_DIRECTORY}/${TEMPORARY_DATA_DIRECTORY}.`,
        "success",
      ),
    )
    return "list"
  }
  if (options.yes) return "remove"
  if (options.dryRun || !canPrompt(options)) return "list"
  return confirmRemoval(discardable.length, sumBytes(discardable))
}

function printJson(
  plan: CleanupPlan,
  options: CleanOptions,
  { removed, skipped, failures }: DataRemoval,
) {
  const { scan, discardable, kept, limitMb, nowMs } = plan
  const describe = (entry: DataEntry) => ({
    ...entry,
    ageHours: ageInHours(entry, nowMs),
  })
  console.log(
    JSON.stringify(
      {
        ok: failures.length === 0,
        mode: options.yes ? "remove" : "dry-run",
        dataDirectory: scan.dataDirectory,
        totalBytes: scan.totalBytes,
        managedBytes: scan.managedBytes,
        limitBytes: limitMb === 0 ? null : limitMb * BYTES_PER_MB,
        olderThanHours: options.olderThanHours,
        discardable: discardable.map(describe),
        kept: kept.map(describe),
        removed: removed.map((entry) => entry.path),
        skipped: skipped.map(({ entry, reason }) => ({
          path: entry.path,
          reason,
        })),
        failures: failures.map((failure) => ({
          path: failure.entry.path,
          code: errorCode(failure.error),
        })),
        ...(options.yes || discardable.length === 0
          ? {}
          : { command: buildRemovalCommand(options) }),
      },
      null,
      2,
    ),
  )
}

function printOutcome(
  decision: Decision,
  plan: CleanupPlan,
  { removed, skipped, failures }: DataRemoval,
  options: CleanOptions,
) {
  if (removed.length > 0)
    console.log(
      color(
        `✓ Borradas ${String(removed.length)} entradas (${formatBytes(sumBytes(removed))}).`,
        "success",
      ),
    )
  for (const { entry, reason } of skipped)
    console.log(color(`↷ Se conserva ${entry.path}: ${reason}.`, "muted"))
  for (const failure of failures) {
    console.error(
      color(
        `✗ No se pudo borrar ${failure.entry.path} (${errorCode(failure.error)}). Cerrá el proceso que lo usa y volvé a correr ${COMMAND}.`,
        "error",
      ),
    )
  }
  if (decision === "declined") console.log("No se borró nada.")
  if (decision === "list" && plan.discardable.length > 0)
    console.log(`Para borrarlo, corré ${buildRemovalCommand(options)}.`)
}

function reportUsageError(error: UsageError, argv: string[]) {
  if (argv.includes("--json")) {
    console.log(
      JSON.stringify({
        ok: false,
        error: { code: "invalid_usage", message: error.message },
        command: COMMAND + " -- --help",
      }),
    )
  } else {
    console.error(
      color(`✗ ${error.message} Corré ${COMMAND} -- --help.`, "error"),
    )
  }
}

async function main(argv: string[]) {
  let options
  try {
    options = parseOptions(argv)
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    reportUsageError(error, argv)
    return EXIT.usage
  }
  if (options === "help") {
    process.stdout.write(HELP)
    return EXIT.ok
  }
  if (options === "version") {
    console.log(VERSION)
    return EXIT.ok
  }

  const nowMs = Date.now()
  const scan = await scanDataDirectory(options.projectDirectory, {
    staleMs: hoursToMs(options.olderThanHours),
    nowMs,
  })
  const plan: CleanupPlan = {
    scan,
    nowMs,
    limitMb: readDataLimitMb(),
    discardable: scan.entries.filter((entry) => entry.discardable),
    kept: scan.entries.filter((entry) => !entry.discardable),
  }
  const jsonDecision: Decision = options.yes ? "remove" : "list"
  const decision = options.json
    ? jsonDecision
    : await presentPlan(plan, options)
  if (decision === "cancelled") {
    console.error(color("Cancelado. No se borró nada.", "warning"))
    return EXIT.cancelled
  }
  const removal =
    decision === "remove"
      ? await removeDataEntries(options.projectDirectory, plan.discardable, {
          staleMs: hoursToMs(options.olderThanHours),
        })
      : EMPTY_REMOVAL
  if (options.json) printJson(plan, options, removal)
  else printOutcome(decision, plan, removal, options)
  return removal.failures.length === 0 ? EXIT.ok : EXIT.failed
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error(
    color(
      `✗ La limpieza de .data falló: ${error instanceof Error ? error.message : "error desconocido"}`,
      "error",
    ),
  )
  process.exitCode = EXIT.failed
}
