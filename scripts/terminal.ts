const SPINNER_INTERVAL_MS = 100
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
const COLOR = {
  heading: "\u001b[36m",
  success: "\u001b[32m",
  error: "\u001b[31m",
  reset: "\u001b[0m",
}
const interactive =
  process.stdout.isTTY &&
  !Object.hasOwn(process.env, "NO_COLOR") &&
  process.env.TERM !== "dumb"

/** Colorea el texto solo en una terminal interactiva sin `NO_COLOR`. */
export function color(text: string, style: "heading" | "success" | "error") {
  return interactive ? COLOR[style] + text + COLOR.reset : text
}

/**
 * Muestra un spinner con la etiqueta del paso y devuelve la función que lo detiene y restaura el cursor.
 * Sin terminal interactiva imprime la etiqueta una vez.
 */
export function showProgress(label: string) {
  if (!interactive) {
    console.log(label)
    return () => {}
  }
  let frame = 0
  process.stdout.write("\u001b[?25l")
  const timer = setInterval(() => {
    process.stdout.clearLine(0)
    process.stdout.cursorTo(0)
    process.stdout.write(
      color(
        SPINNER_FRAMES[frame % SPINNER_FRAMES.length] + " " + label,
        "heading",
      ),
    )
    frame++
  }, SPINNER_INTERVAL_MS)
  return () => {
    clearInterval(timer)
    process.stdout.clearLine(0)
    process.stdout.cursorTo(0)
    process.stdout.write("\u001b[?25h")
  }
}
