import {
  checkDataDirectory,
  DATA_LIMIT_ENV,
  formatBytes,
  formatEntryRow,
} from "./data-storage"
import {
  CANCEL_EXIT_CODES,
  listenForCancellation,
  type CancelSignal,
} from "./parallel-checks/cancellation"
import {
  runCommandsInParallel,
  type ParallelCommand,
} from "./parallel-checks/run-commands"
import {
  describePending,
  renderStepLine,
  renderSummary,
  type OutputMode,
} from "./parallel-checks/report"
import {
  color,
  isContinuousIntegration,
  isUnderAgent,
  showProgress,
  supportsColor,
} from "./terminal"

/**
 * Validaciones rápidas que corren antes de cada push, todas a la vez: son independientes y en serie el total
 * era la suma (~36 s medidos contra ~25 s en paralelo). CI repite el conjunto completo, build incluido.
 */
const checks: ParallelCommand[] = [
  {
    id: "types",
    label: "Comprobar tipos con tsrs",
    command: "bun",
    args: ["run", "check:types"],
  },
  {
    id: "lint",
    label: "Revisar lint",
    command: "bun",
    args: ["lint", "--type-aware"],
  },
  {
    id: "review-findings",
    label: "Verificar los hallazgos de revisión promovidos",
    command: "bun",
    args: ["run", "check:review-findings"],
  },
  {
    id: "tests",
    label: "Ejecutar tests",
    command: "bun",
    args: ["run", "test"],
  },
]

const TOTAL_STEPS = checks.length + 1
const EXIT_FAILED = 1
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

/** Corre los chequeos a la vez, muestra cada uno al terminar y devuelve cómo terminaron. */
async function runChecks(): Promise<
  | { outcome: "passed" | "failed" }
  | { outcome: "cancelled"; signal: CancelSignal }
> {
  const cancellation: { signal?: CancelSignal } = {}
  const mode: OutputMode = supportsColor(process.stdout) ? "color" : "plain"
  const animate =
    mode === "color" && !isContinuousIntegration() && !isUnderAgent()
  const pending = new Map(checks.map((check) => [check.id, check.label]))
  const pendingLabels = () => describePending([...pending.values()])
  let stopProgress = animate ? showProgress(pendingLabels) : () => {}
  if (!animate) console.log(pendingLabels())
  let finishedCount = 0
  const startedAt = performance.now()
  const run = runCommandsInParallel(checks, {
    cwd: process.cwd(),
    env: process.env,
    onFinish: ({ command, passed, durationMs, output }) => {
      // Tras una cancelación, los chequeos cortados no son fallas: no se informan uno por uno.
      if (cancellation.signal) return
      pending.delete(command.id)
      finishedCount++
      stopProgress()
      const line = renderStepLine(
        {
          position: finishedCount + 1,
          total: TOTAL_STEPS,
          label: command.label,
          passed,
          durationMs,
        },
        mode,
      )
      if (passed) console.log(line)
      else {
        console.error(line)
        // La salida del chequeo que falló va entera y junta, sin mezclarse con la de los otros.
        if (output.trim()) console.error(output.trimEnd())
      }
      stopProgress =
        animate && pending.size > 0 ? showProgress(pendingLabels) : () => {}
    },
  })
  // Ctrl+C (SIGINT) o SIGTERM cortan los chequeos con sus procesos hijos (workers de Bun, linter) y restauran
  // el cursor; `done` resuelve cuando terminan de cerrarse.
  const stopListening = listenForCancellation((signal) => {
    cancellation.signal = signal
    stopProgress()
    run.cancel()
  })
  const results = await run.done
  stopListening()
  if (cancellation.signal)
    return { outcome: "cancelled", signal: cancellation.signal }
  console.log(
    "\n" +
      renderSummary(
        results.map(({ command, passed, durationMs, exitCode }) => ({
          label: command.label,
          passed,
          durationMs,
          exitCode,
        })),
        performance.now() - startedAt,
        mode,
      ),
  )
  return {
    outcome: results.every((result) => result.passed) ? "passed" : "failed",
  }
}

console.log(color("Validación antes de subir cambios", "heading"))
try {
  if (!(await checkDataGrowth())) process.exitCode = EXIT_FAILED
} catch (error) {
  console.error(
    color(
      `✗ No se pudo revisar .data: ${error instanceof Error ? error.message : "error desconocido"}`,
      "error",
    ),
  )
  process.exitCode = EXIT_FAILED
}
if (!process.exitCode) {
  const result = await runChecks()
  if (result.outcome === "passed")
    console.log(
      color("✓ Validación terminada. Git puede continuar.", "success"),
    )
  else if (result.outcome === "cancelled") {
    console.error(
      color(
        "✗ Validación cancelada: se cortaron los chequeos que seguían corriendo. Git no subió los cambios.",
        "error",
      ),
    )
    process.exitCode = CANCEL_EXIT_CODES[result.signal]
  } else {
    console.error(color("✗ Git no subió los cambios.", "error"))
    process.exitCode = EXIT_FAILED
  }
}
