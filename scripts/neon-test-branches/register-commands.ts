import {
  addMinutes,
  buildDeleteCommand,
  buildTestBranchName,
  echoInput,
  isProtectedBranch,
  parseTtlMinutes,
  UsageError,
  type NeonBranch,
  type RegisteredBranch,
} from "./branch-rules"
import {
  withProgress,
  type CommandDependencies,
  type OutputMode,
} from "./command-context"
import { CHECK_COMMAND, DEFAULT_TEST_BRANCH_TTL, EXIT_CODE } from "./constants"
import { createPrinter } from "./report"

const REGISTER_STEPS = 2

interface RegistrationInput {
  reason: string
  ttl: string | undefined
  mode: OutputMode
}

/** Creates `agent-<date>-<reason>` from the default branch with an expiration in Neon, and registers it. */
export async function createTestBranch(
  reasonWords: readonly string[],
  input: Omit<RegistrationInput, "reason">,
  dependencies: CommandDependencies,
) {
  const now = dependencies.now()
  const reason = reasonWords.join(" ")
  const name = buildTestBranchName(reason, now)
  const expiresAt = addMinutes(
    now,
    parseTtlMinutes(input.ttl ?? DEFAULT_TEST_BRANCH_TTL),
  ).toISOString()
  const { api, projectId } = dependencies.connect()
  const printer = createPrinter(dependencies.terminal.colors)
  if (input.mode === "human") dependencies.terminal.err(printer.header())
  const label = printer.step(1, REGISTER_STEPS, `Crear ${name} en Neon`)
  const branch = await withProgress(
    dependencies.terminal,
    input.mode,
    label,
    () => api.createBranch(name, expiresAt),
  )
  return saveRegistration(
    branch,
    { projectId, reason, now, expiresAt, mode: input.mode },
    dependencies,
  )
}

/** Registers a branch created elsewhere (MCP, console, neonctl) so the check tracks it. Refuses protected branches. */
export async function registerTestBranch(
  operands: readonly string[],
  input: RegistrationInput,
  dependencies: CommandDependencies,
) {
  const [branchId, ...extra] = operands
  if (!branchId || extra.length > 0) {
    throw new UsageError(
      "missing_branch_id",
      "Indicá un solo id de rama, por ejemplo: bun run db:branch:register br-ejemplo-123 --reason migracion.",
    )
  }
  const now = dependencies.now()
  const expiresAt = addMinutes(
    now,
    parseTtlMinutes(input.ttl ?? DEFAULT_TEST_BRANCH_TTL),
  ).toISOString()
  const { api, projectId } = dependencies.connect()
  const printer = createPrinter(dependencies.terminal.colors)
  if (input.mode === "human") dependencies.terminal.err(printer.header())
  const label = printer.step(
    1,
    REGISTER_STEPS,
    `Buscar ${echoInput(branchId)} en Neon`,
  )
  const branch = await withProgress(
    dependencies.terminal,
    input.mode,
    label,
    () => api.getBranch(branchId),
  )
  if (!branch)
    throw new UsageError(
      "branch_not_found",
      `La rama ${echoInput(branchId)} no existe en el proyecto ${projectId}.`,
    )
  if (isProtectedBranch(branch)) {
    throw new UsageError(
      "protected_branch",
      `${branch.name} (${branch.id}) es la rama principal o está protegida. No se registra como rama de prueba.`,
    )
  }
  return saveRegistration(
    branch,
    { projectId, reason: input.reason, now, expiresAt, mode: input.mode },
    dependencies,
  )
}

interface SaveInput {
  projectId: string
  reason: string
  now: Date
  expiresAt: string
  mode: OutputMode
}

async function saveRegistration(
  branch: NeonBranch,
  input: SaveInput,
  { registry, terminal }: CommandDependencies,
) {
  const entry: RegisteredBranch = {
    id: branch.id,
    name: branch.name,
    projectId: input.projectId,
    reason: input.reason,
    registeredAt: input.now.toISOString(),
    expiresAt: branch.expires_at ?? input.expiresAt,
  }
  const entries = await registry.read()
  await registry.write([
    ...entries.filter((existing) => existing.id !== branch.id),
    entry,
  ])
  const deleteCommand = buildDeleteCommand(CHECK_COMMAND, branch.id)
  if (input.mode === "json") {
    terminal.out(
      JSON.stringify({
        ok: true,
        branch: entry,
        checkCommand: CHECK_COMMAND,
        deleteCommand,
      }),
    )
    return EXIT_CODE.clean
  }
  const printer = createPrinter(terminal.colors)
  terminal.err(
    printer.step(
      REGISTER_STEPS,
      REGISTER_STEPS,
      "Registrar la rama en este equipo",
    ),
  )
  terminal.out(
    printer.status("done", `Rama ${branch.name} (${branch.id}) registrada.`),
  )
  terminal.out(
    branch.expires_at
      ? printer.status("done", `Neon la borra sola el ${branch.expires_at}.`)
      : printer.status(
          "warning",
          "Neon no la borra sola: no tiene vencimiento.",
        ),
  )
  terminal.out(
    printer.status(
      "warning",
      "Pedí la conexión con el MCP de Neon o la consola. Este comando no la imprime.",
    ),
  )
  terminal.out(
    printer.summary(
      "warning",
      "Al terminar la prueba, borrala y verificá con:",
    ),
  )
  terminal.out("    " + deleteCommand)
  return EXIT_CODE.clean
}
