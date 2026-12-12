import { parseArgs } from "node:util"
import {
  DEFAULT_FRAMEWORK,
  DEFAULT_TARGET,
  validateOptions,
  type ProjectOptions,
} from "./contract"

export const COMMAND = "bun run init:app"
export const VERSION = "1.0.0"
export const EXAMPLE_NAME = "mi-proyecto"
export const NO_FEATURES = "none"
const DEFAULT_DIRECTORY = "."
export const WIZARD_DIRECTORY = ".."

const FLAGS = {
  name: { type: "string" },
  "output-dir": { type: "string" },
  framework: { type: "string" },
  target: { type: "string" },
  features: { type: "string", multiple: true },
  "no-input": { type: "boolean" },
  "dry-run": { type: "boolean", short: "n" },
  yes: { type: "boolean", short: "y" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "V" },
  json: { type: "boolean" },
} as const

export function parseFlags(args: string[]) {
  try {
    const { values, tokens } = parseArgs({ args, options: FLAGS, tokens: true })
    const seen = new Set<string>()
    for (const token of tokens) {
      if (token.kind !== "option" || token.name === "features") continue
      if (seen.has(token.name))
        throw new Error(`Usá --${token.name} una sola vez.`)
      seen.add(token.name)
    }
    return values
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    const flag = error.message.match(/--?[a-zA-Z][\w-]*/u)?.[0]
    throw new Error(
      flag
        ? `Opción inválida o incompleta (${flag}).`
        : "Usá --name para indicar el nombre del proyecto.",
      { cause: error },
    )
  }
}

export type Flags = ReturnType<typeof parseFlags>

/** Valida los valores explícitos antes de tomar el teclado. El ejemplo solo valida los demás campos. */
export function initialOptions(flags: Flags): ProjectOptions {
  const features =
    flags.features?.flatMap((value) =>
      value.split(",").map((entry) => entry.trim()),
    ) ?? []
  const options = {
    name: flags.name ?? EXAMPLE_NAME,
    outputDir: flags["output-dir"] ?? DEFAULT_DIRECTORY,
    framework: flags.framework ?? DEFAULT_FRAMEWORK,
    target: flags.target ?? DEFAULT_TARGET,
    features:
      features.length === 1 && features[0] === NO_FEATURES ? [] : features,
  }
  validateOptions(options)
  return options
}

function quoteDirectory(directory: string) {
  if (/^[\w@+=:,./-]+$/u.test(directory)) return directory
  const quote = process.platform === "win32" ? "''" : "'\\''"
  return `'${directory.replaceAll("'", quote)}'`
}

/** Comando para POSIX o PowerShell, con el directorio como un único argumento. */
export function equivalentCommand(
  options: ProjectOptions,
  { dryRun }: { dryRun: boolean },
) {
  return [
    COMMAND,
    "--name",
    options.name,
    "--framework",
    options.framework,
    "--target",
    options.target,
    "--features",
    options.features.join(",") || NO_FEATURES,
    `--output-dir=${quoteDirectory(options.outputDir ?? DEFAULT_DIRECTORY)}`,
    ...(dryRun ? ["--dry-run"] : []),
  ].join(" ")
}

export function startCommand(directory: string) {
  return `cd ${quoteDirectory(directory)} && bun install && bun dev`
}
