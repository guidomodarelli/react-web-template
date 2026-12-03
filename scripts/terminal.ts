import { styleText } from "node:util"

const SPINNER_INTERVAL_MS = 100
const MS_PER_SECOND = 1000
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
const HIDE_CURSOR = "\u001b[?25l"
const SHOW_CURSOR = "\u001b[?25h"
/** Variables que definen los agentes al correr comandos, aunque usen una pseudoconsola. */
const AGENT_ENVIRONMENT = [
  "CLAUDECODE",
  "CODEX_SANDBOX",
  "CODEX_THREAD_ID",
  "HERMES_SESSION",
]
/** `AGENT=1` fuerza el modo agente y `AGENT=0` lo desactiva, para probar los dos modos. */
const AGENT_OVERRIDE_ENV = "AGENT"

const STYLE_FORMAT = {
  heading: "cyan",
  success: "green",
  error: "red",
  warning: "yellow",
  muted: "dim",
} as const

export type TerminalStyle = keyof typeof STYLE_FORMAT

/** Símbolos de estado compartidos por los scripts: hecho, saltado, cambiado, aviso y error. */
export const STATUS_SYMBOL = {
  done: "✓",
  skipped: "↷",
  changed: "✎",
  warning: "!",
  error: "✗",
} as const

export type StatusKind = keyof typeof STATUS_SYMBOL

export const STATUS_STYLE: Record<StatusKind, TerminalStyle> = {
  done: "success",
  skipped: "muted",
  changed: "heading",
  warning: "warning",
  error: "error",
}

/** Color y animación solo en una TTY que no pidió texto plano con `NO_COLOR` o `TERM=dumb`. */
export function supportsColor(
  stream: { isTTY?: boolean },
  environment: NodeJS.ProcessEnv = process.env,
) {
  return (
    stream.isTTY === true &&
    !Object.hasOwn(environment, "NO_COLOR") &&
    environment.TERM !== "dumb"
  )
}

/** Pinta el texto solo cuando `enabled` es verdadero, así ambos modos dicen las mismas palabras. */
export function paint(text: string, style: TerminalStyle, enabled: boolean) {
  return enabled
    ? styleText(STYLE_FORMAT[style], text, { validateStream: false })
    : text
}

/** Pinta para stdout según su soporte de color. */
export function color(text: string, style: TerminalStyle) {
  return paint(text, style, supportsColor(process.stdout))
}

/** Indica si el comando corre bajo un agente, que no puede responder preguntas aunque haya TTY. */
export function isUnderAgent(environment: NodeJS.ProcessEnv = process.env) {
  const override = environment[AGENT_OVERRIDE_ENV]
  if (override === "1") return true
  if (override === "0") return false
  return AGENT_ENVIRONMENT.some((name) => (environment[name] ?? "") !== "")
}

/** Indica si `CI` está activo con un valor verdadero. */
export function isContinuousIntegration(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const value = (environment.CI ?? "").toLowerCase()
  return value !== "" && value !== "0" && value !== "false"
}

/** Indica si se le puede preguntar algo a una persona por la terminal. */
export function canPromptPerson(environment: NodeJS.ProcessEnv = process.env) {
  return (
    process.stdin.isTTY &&
    process.stderr.isTTY &&
    !isContinuousIntegration(environment) &&
    environment.TERM !== "dumb" &&
    !isUnderAgent(environment)
  )
}

export function restoreCursor(stream: NodeJS.WriteStream) {
  stream.write(SHOW_CURSOR)
}

/**
 * Muestra un spinner en `stream` mientras corre un paso y devuelve la función que lo detiene.
 * `label` puede ser una función, que se vuelve a leer en cada cuadro (por ejemplo, para listar lo que sigue
 * corriendo). Sin soporte de color imprime la etiqueta una vez. La función devuelta restaura el cursor.
 */
export function showProgress(
  label: string | (() => string),
  stream: NodeJS.WriteStream = process.stdout,
) {
  const readLabel = typeof label === "function" ? label : () => label
  if (!supportsColor(stream)) {
    stream.write(readLabel() + "\n")
    return () => {}
  }
  let frame = 0
  const startedAt = Date.now()
  stream.write(HIDE_CURSOR)
  const timer = setInterval(() => {
    const seconds = Math.floor((Date.now() - startedAt) / MS_PER_SECOND)
    stream.clearLine(0)
    stream.cursorTo(0)
    stream.write(
      paint(
        `${SPINNER_FRAMES[frame % SPINNER_FRAMES.length]} ${readLabel()} (${String(seconds)} s)`,
        "heading",
        true,
      ),
    )
    frame++
  }, SPINNER_INTERVAL_MS)
  return () => {
    clearInterval(timer)
    stream.clearLine(0)
    stream.cursorTo(0)
    restoreCursor(stream)
  }
}
