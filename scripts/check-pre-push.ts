import { execFile } from "node:child_process"
import { promisify } from "node:util"
import {
  checkDataDirectory,
  DATA_LIMIT_ENV,
  formatBytes,
  formatEntryRow,
} from "./data-storage"
import { color, showProgress } from "./terminal"

const run = promisify(execFile)
/** Validaciones rápidas que corren antes de cada push. CI repite el conjunto completo, build incluido. */
const checks = [
  { label: "Comprobar tipos", command: "bun", args: ["check"] },
  { label: "Revisar lint", command: "bun", args: ["lint", "--type-aware"] },
  {
    label: "Verificar los hallazgos de revisión promovidos",
    command: "bun",
    args: ["run", "check:review-findings"],
  },
  { label: "Ejecutar tests", command: "bun", args: ["run", "test"] },
]

const TOTAL_STEPS = checks.length + 1
const DATA_CLEAN_COMMAND = "bun run data:clean"
const LARGEST_ENTRIES_SHOWN = 5

/** Revisa que `.data` no crezca sin control. Bloquea solo si lo no persistente supera el límite; los restos viejos solo avisan. */
async function checkDataGrowth() {
  const step = `[1/${String(TOTAL_STEPS)}] Revisar el tamaño de .data`
  const result = await checkDataDirectory(process.cwd())
  const limit =
    result.limitBytes === undefined
      ? "sin límite"
      : `límite ${formatBytes(result.limitBytes)}`
  if (result.status === "over-limit") {
    console.error(
      color(
        `✗ ${step}: ${formatBytes(result.scan.managedBytes)} fuera de los datos persistentes (${limit}). Git no subió los cambios.`,
        "error",
      ),
    )
    const largest = result.scan.entries
      .filter((entry) => entry.kind !== "persistent")
      .sort((left, right) => right.sizeBytes - left.sizeBytes)
      .slice(0, LARGEST_ENTRIES_SHOWN)
    for (const entry of largest)
      console.error(
        formatEntryRow(entry, { note: "· " + (entry.inUse ?? entry.reason) }),
      )
    console.error(
      `Corré ${DATA_CLEAN_COMMAND} para revisar y borrar lo descartable (con -- --older-than 0 incluye lo reciente), ` +
        `o subí el límite con ${DATA_LIMIT_ENV}=<MB> (0 lo desactiva).`,
    )
    return false
  }
  if (result.status === "stale") {
    console.log(
      color(
        `! ${step}: ${String(result.discardable.length)} restos sin uso (${formatBytes(result.discardableBytes)}). ` +
          `Corré ${DATA_CLEAN_COMMAND} para borrarlos.`,
        "warning",
      ),
    )
    return true
  }
  console.log(
    color(
      `✓ ${step} (${formatBytes(result.scan.managedBytes)}, ${limit})`,
      "success",
    ),
  )
  return true
}

function printFailureOutput(failure: unknown) {
  if (typeof failure === "object" && failure !== null && "stdout" in failure) {
    const outputs = [failure.stdout, "stderr" in failure ? failure.stderr : ""]
    for (const output of outputs)
      if (typeof output === "string" && output.trim())
        console.error(output.trimEnd())
    return
  }
  console.error(
    failure instanceof Error
      ? failure.message
      : "Ejecutá bun run check:pre-push para revisar el error.",
  )
}

console.log(color("Validación antes de subir cambios", "heading"))
try {
  if (!(await checkDataGrowth())) process.exitCode = 1
} catch (error) {
  console.error(
    color(
      `✗ No se pudo revisar .data: ${error instanceof Error ? error.message : "error desconocido"}`,
      "error",
    ),
  )
  process.exitCode = 1
}
for (const [index, check] of process.exitCode ? [] : checks.entries()) {
  const step = `[${String(index + 2)}/${String(TOTAL_STEPS)}] ${check.label}`
  const stopProgress = showProgress(step)
  process.once("SIGINT", stopProgress)
  let failure: unknown
  try {
    await run(check.command, check.args, { windowsHide: true })
  } catch (error) {
    failure = error
  } finally {
    process.off("SIGINT", stopProgress)
    stopProgress()
  }
  if (failure) {
    console.error(color(`✗ ${step}. Git no subió los cambios.`, "error"))
    printFailureOutput(failure)
    process.exitCode = 1
    break
  }
  console.log(color(`✓ ${step}`, "success"))
}
if (!process.exitCode)
  console.log(color("✓ Validación terminada. Git puede continuar.", "success"))
