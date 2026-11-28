import { parseArgs } from "node:util"
import { echoInput, UsageError } from "./branch-rules"
import { checkTestBranches } from "./check-command"
import {
  CancelledError,
  type CommandDependencies,
  type CommandTerminal,
  type OutputMode,
} from "./command-context"
import {
  CHECK_COMMAND,
  DEFAULT_TEST_BRANCH_TTL,
  EXIT_CODE,
  TEST_BRANCH_PREFIX,
} from "./constants"
import { NeonApiError } from "./neon-api"
import { createTestBranch, registerTestBranch } from "./register-commands"
import { createPrinter } from "./report"

export type { CommandDependencies, CommandTerminal } from "./command-context"

const HELP = `Ramas de prueba en Neon

Crea, registra y verifica las ramas de Neon que se usan para probar. Falla si alguna sigue existiendo.

Ejemplos:
  bun run db:branch:create migracion-pagos --ttl 2h
  bun run db:branch:check --delete --yes

Comandos:
  create <motivo>        Crea ${TEST_BRANCH_PREFIX}<fecha>-<hora>-<motivo> desde la rama principal, con vencimiento en Neon.
  register <id-de-rama>  Registra una rama de prueba creada por otra vía (MCP, consola o neonctl).
  check                  Falla si queda alguna rama registrada o con el prefijo ${TEST_BRANCH_PREFIX}. Es el comando por defecto.

Opciones:
  --ttl <duración>       Vencimiento en Neon al crear: 30m, 4h o 2d. Por defecto ${DEFAULT_TEST_BRANCH_TTL}. Al registrar solo se anota.
  --reason <motivo>      Motivo que se anota al registrar una rama.
  --delete               En check, borra las ramas de prueba que quedan. Nunca la principal ni ramas protegidas.
  --branch <id>          Con --delete, limita el borrado a esa rama. Se puede repetir.
  -y, --yes              Borra sin preguntar.
  --no-input             No pregunta nunca. Sin --yes, --delete termina con código 2.
  --json                 Imprime un único documento JSON en stdout.
  -h, --help             Muestra esta ayuda.

Entorno:
  NEON_API_KEY           Clave de la API de Neon. No se imprime nunca.
  NEON_PROJECT_ID        Proyecto de Neon de esta instalación.

Códigos de salida:
  0                      No quedan ramas de prueba, o el comando terminó bien.
  1                      Quedan ramas de prueba en Neon.
  2                      Uso incorrecto, configuración faltante o borrado sin confirmar.
  3                      Neon no respondió.
  130                    Cancelado.
`

const COMMANDS = ["create", "register", "check"] as const
const NEON_HINT = "Revisá NEON_API_KEY, NEON_PROJECT_ID y la conexión."
const UNEXPECTED_EXIT_CODE = 1

function parseCommandLine(argv: readonly string[]) {
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        ttl: { type: "string" },
        reason: { type: "string" },
        delete: { type: "boolean" },
        branch: { type: "string", multiple: true },
        yes: { type: "boolean", short: "y" },
        "no-input": { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    })
  } catch (error) {
    // parseArgs explains the offending option in English; it is kept verbatim inside the Spanish hint.
    const detail =
      error instanceof Error ? echoInput(error.message) : "opción inválida"
    throw new UsageError(
      "invalid_arguments",
      `Revisá las opciones (${detail}). Corré ${CHECK_COMMAND} --help.`,
      { cause: error },
    )
  }
}

/** Runs one invocation and returns its exit code. Expected failures are reported, never thrown. */
export async function runTestBranchesCommand(
  argv: readonly string[],
  dependencies: CommandDependencies,
) {
  let mode: OutputMode = argv.includes("--json") ? "json" : "human"
  try {
    const { values, positionals } = parseCommandLine(argv)
    mode = values.json ? "json" : "human"
    if (values.help) {
      dependencies.terminal.out(HELP)
      return EXIT_CODE.clean
    }
    const [rawCommand = "check", ...operands] = positionals
    const command = COMMANDS.find((name) => name === rawCommand)
    if (!command) {
      throw new UsageError(
        "unknown_command",
        `Comando desconocido «${echoInput(rawCommand)}». Usá create, register o check.`,
      )
    }
    if (command === "create")
      return await createTestBranch(
        operands,
        { ttl: values.ttl, mode },
        dependencies,
      )
    if (command === "register")
      return await registerTestBranch(
        operands,
        { ttl: values.ttl, reason: values.reason ?? "", mode },
        dependencies,
      )
    // A bare id would be ignored and `--delete --yes` would then delete every eligible branch.
    if (operands.length > 0)
      throw new UsageError(
        "unexpected_operands",
        `check no recibe ids sueltos (recibí «${echoInput(operands.join(" "))}»). Para borrar una rama usá --delete --branch <id>.`,
      )
    if (values.branch && !values.delete)
      throw new UsageError(
        "branch_without_delete",
        "--branch solo se usa junto con --delete.",
      )
    return await checkTestBranches(
      {
        deleteBranches: values.delete === true,
        requestedIds: values.branch ?? [],
        confirmed: values.yes === true,
        canPrompt:
          dependencies.terminal.canPrompt &&
          values["no-input"] !== true &&
          mode === "human",
        mode,
      },
      dependencies,
    )
  } catch (error) {
    return reportFailure(error, mode, dependencies.terminal)
  }
}

function describeFailure(error: unknown) {
  if (error instanceof UsageError)
    return {
      code: error.code,
      message: error.message,
      exitCode: EXIT_CODE.usage,
    }
  if (error instanceof NeonApiError)
    return {
      code: error.code,
      message: `${error.message} ${NEON_HINT}`,
      exitCode: EXIT_CODE.neonUnavailable,
    }
  const errorType = error instanceof Error ? error.name : typeof error
  return {
    code: "unexpected_error",
    message: `No se pudo completar el comando de ramas de prueba (${errorType}).`,
    exitCode: UNEXPECTED_EXIT_CODE,
  }
}

function reportFailure(
  error: unknown,
  mode: OutputMode,
  terminal: CommandTerminal,
) {
  const printer = createPrinter(terminal.colors)
  if (error instanceof CancelledError) {
    terminal.err(
      printer.status("skipped", "Cancelado. No se borró ninguna rama."),
    )
    return EXIT_CODE.cancelled
  }
  const { code, message, exitCode } = describeFailure(error)
  if (mode === "json")
    terminal.out(JSON.stringify({ ok: false, error: { code, message } }))
  else terminal.err(printer.status("error", message))
  return exitCode
}
