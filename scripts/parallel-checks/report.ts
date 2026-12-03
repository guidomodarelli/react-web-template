/**
 * Textos del progreso y del resumen de los chequeos en paralelo. No escriben ni corren procesos: devuelven
 * texto, así los tests cubren el modo plano y el de color sin una terminal real.
 */
import { paint, STATUS_STYLE, STATUS_SYMBOL } from "../terminal"

const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60

/** Cómo se escribe la salida: con colores ANSI o en texto plano (sin TTY, con `NO_COLOR`). */
export type OutputMode = "color" | "plain"

export type CheckResult = {
  label: string
  passed: boolean
  durationMs: number
  exitCode: number | null
}

/** Duración legible en español: `850 ms`, `12,3 s` o `1 min 05 s`. */
export function formatDuration(milliseconds: number) {
  if (milliseconds < MS_PER_SECOND)
    return `${String(Math.round(milliseconds))} ms`
  const seconds = milliseconds / MS_PER_SECOND
  if (seconds < SECONDS_PER_MINUTE)
    return `${seconds.toFixed(1).replace(".", ",")} s`
  const wholeSeconds = Math.round(seconds)
  const minutes = Math.floor(wholeSeconds / SECONDS_PER_MINUTE)
  const rest = String(wholeSeconds % SECONDS_PER_MINUTE).padStart(2, "0")
  return `${String(minutes)} min ${rest} s`
}

/** Línea de un chequeo terminado: `[3/5] ✓ Revisar lint · 5,7 s`. */
export function renderStepLine(
  step: { position: number; total: number } & Omit<CheckResult, "exitCode">,
  mode: OutputMode,
) {
  const colorEnabled = mode === "color"
  const kind = step.passed ? "done" : "error"
  const counter = paint(
    `[${String(step.position)}/${String(step.total)}]`,
    "heading",
    colorEnabled,
  )
  const state = paint(STATUS_SYMBOL[kind], STATUS_STYLE[kind], colorEnabled)
  const duration = paint(
    `· ${formatDuration(step.durationMs)}`,
    "muted",
    colorEnabled,
  )
  return `${counter} ${state} ${step.label} ${duration}`
}

/** Texto del progreso mientras quedan chequeos corriendo; el spinner le suma el tiempo transcurrido. */
export function describePending(labels: readonly string[]) {
  return `Corriendo: ${labels.join(", ")}`
}

/**
 * Resumen final: los que fallaron primero, cada uno con su duración, y el tiempo de pared contra la suma en
 * serie, que es lo que tardaría correrlos uno detrás de otro.
 */
export function renderSummary(
  results: readonly CheckResult[],
  wallMs: number,
  mode: OutputMode,
) {
  const colorEnabled = mode === "color"
  const failed = results.filter((result) => !result.passed)
  const passed = results.filter((result) => result.passed)
  const labelWidth = Math.max(...results.map((result) => result.label.length))
  const serialMs = results.reduce(
    (total, result) => total + result.durationMs,
    0,
  )
  const row = (result: CheckResult) => {
    const kind = result.passed ? "done" : "error"
    const state = paint(STATUS_SYMBOL[kind], STATUS_STYLE[kind], colorEnabled)
    const exit = result.passed
      ? ""
      : paint(
          ` (código ${result.exitCode === null ? "sin código" : String(result.exitCode)})`,
          "muted",
          colorEnabled,
        )
    const duration = paint(
      formatDuration(result.durationMs),
      "muted",
      colorEnabled,
    )
    return `  ${state} ${result.label.padEnd(labelWidth)}  ${duration}${exit}`
  }
  const sections: string[] = []
  if (failed.length > 0)
    sections.push(
      paint(`Fallaron (${String(failed.length)})`, "error", colorEnabled),
      ...failed.map(row),
    )
  if (passed.length > 0)
    sections.push(
      paint(`Pasaron (${String(passed.length)})`, "success", colorEnabled),
      ...passed.map(row),
    )
  const verdict =
    failed.length > 0
      ? paint(
          `${STATUS_SYMBOL.error} ${String(failed.length)} de ${String(results.length)} chequeos fallaron`,
          "error",
          colorEnabled,
        )
      : paint(
          `${STATUS_SYMBOL.done} Todos los chequeos pasaron`,
          "success",
          colorEnabled,
        )
  const timing = paint(
    `${formatDuration(wallMs)} en paralelo · ${formatDuration(serialMs)} sumando cada uno`,
    "muted",
    colorEnabled,
  )
  return [...sections, "", `${verdict} ${timing}`].join("\n")
}
