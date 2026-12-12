import {
  COMMAND,
  EXAMPLE_NAME,
  NO_FEATURES,
  WIZARD_DIRECTORY,
  VERSION,
  type Flags,
} from "../arguments"
import {
  DEFAULT_FRAMEWORK,
  DEFAULT_TARGET,
  FEATURES,
  FRAMEWORKS,
  TARGETS,
} from "../contract"
import { colorEnabled, heading } from "./display"
import { canAsk, withSession } from "./wizard"

const EXAMPLES = [
  `${COMMAND} --name ${EXAMPLE_NAME}`,
  `${COMMAND} --name tienda --framework next --features auth,pwa`,
]
const OPTIONS: [string, string][] = [
  [
    "--name <nombre>",
    "Carpeta nueva. Usá minúsculas, números y guiones internos.",
  ],
  [
    "--output-dir <ruta>",
    `Directorio existente. El asistente sugiere ${WIZARD_DIRECTORY} y con flags se usa el directorio actual.`,
  ],
  [
    "--framework <valor>",
    `${FRAMEWORKS.join(" o ")}. Por defecto, ${DEFAULT_FRAMEWORK}.`,
  ],
  [
    "--target <destino>",
    `${TARGETS.join(" o ")}. Por defecto, ${DEFAULT_TARGET}.`,
  ],
  [
    "--features <lista>",
    `${FEATURES.join(", ")}. Repetible. Por defecto, ${NO_FEATURES}. auth incluye database. r2 requiere Cloudflare.`,
  ],
  ["-n, --dry-run", "Mostrá el plan sin crear archivos."],
  ["-y, --yes", "Aceptá los valores predeterminados. Requiere --name."],
  ["--no-input", "Desactivá las preguntas. Requiere --name."],
  ["--json", "Emití un documento JSON sin preguntas ni adornos."],
  ["-h, --help", "Consultá esta ayuda."],
  ["-V, --version", "Consultá la versión."],
]
const USAGE = "Sin opciones se abre el asistente.\nSin terminal usá --name."
const EXIT_CODES: [string, string][] = [
  ["0", "Listo o cancelado desde el asistente."],
  ["1", "Falló la creación."],
  ["2", "Faltan datos o hay opciones inválidas."],
  ["130", "Interrupción con Ctrl+C."],
  ["143", "Terminación con SIGTERM."],
]
const HELP_WIDTH = 80
const STACK_BELOW = 56

/** Acomoda cada descripción completa a su columna, incluso en terminales angostas. */
function table(entries: string[][], width: number) {
  const labelWidth = Math.max(...entries.map(([label]) => label.length))
  const stacked = width < STACK_BELOW
  const gap = "  "
  const indent = stacked ? gap : " ".repeat(labelWidth + gap.length)
  return entries
    .map(([label, description]) => {
      const words = description.split(" ")
      const lines: string[] = []
      let current = words.shift() ?? ""
      for (const word of words) {
        if (current.length + word.length + indent.length >= width) {
          lines.push(current)
          current = word
        } else current += " " + word
      }
      lines.push(current)
      const prefix = stacked
        ? `${label}\n${indent}`
        : label.padEnd(labelWidth) + gap
      return prefix + lines.join("\n" + indent)
    })
    .join("\n")
}

async function browseHelp() {
  return withSession(async (session) => {
    const choices = OPTIONS.map(([label, description]) => ({
      value: label,
      description,
    }))
    const selected = await session.select({
      message: "Consultar opción",
      choices: [...choices, { value: "Salir" }],
    })
    if (selected !== "Salir")
      console.error(
        choices.find((choice) => choice.value === selected)?.description,
      )
  })
}

export async function showHelp(flags: Flags) {
  if (flags.json) {
    console.log(
      JSON.stringify({
        ok: true,
        version: VERSION,
        command: COMMAND,
        examples: EXAMPLES,
        options: Object.fromEntries(OPTIONS),
        usage: USAGE,
        exitCodes: Object.fromEntries(EXIT_CODES),
      }),
    )
    return
  }
  const columns = Math.max(
    1,
    Math.min(
      HELP_WIDTH,
      process.stdout.columns || Number(process.env.COLUMNS) || HELP_WIDTH,
    ),
  )
  const colored = colorEnabled(process.stdout)
  console.log(heading({ colored, columns }))
  console.log(
    "\nEjemplos\n" +
      EXAMPLES.filter((example) => example.length <= columns).join("\n"),
  )
  if (canAsk(flags) && colored && colorEnabled(process.stderr))
    return browseHelp()
  console.log("\nOpciones\n" + table(OPTIONS, columns))
  console.log(
    "\n" + USAGE + "\n\nCódigos de salida\n" + table(EXIT_CODES, columns),
  )
}
