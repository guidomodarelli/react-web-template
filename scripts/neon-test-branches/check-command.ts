import {
  findDeletedRegistrations,
  findLeftoverBranches,
  selectBranchesToDelete,
  UsageError,
  type LeftoverBranch,
} from "./branch-rules"
import {
  CancelledError,
  withProgress,
  type CommandDependencies,
  type OutputMode,
} from "./command-context"
import { CHECK_COMMAND, EXIT_CODE } from "./constants"
import type { NeonBranchesApi } from "./neon-api"
import {
  createPrinter,
  describeLeftovers,
  forgottenLine,
  type CheckReport,
} from "./report"

const QUERY_STEP = 1
const COMPARE_STEP = 2
const DELETE_STEP = 3

export interface CheckOptions {
  deleteBranches: boolean
  requestedIds: readonly string[]
  confirmed: boolean
  canPrompt: boolean
  mode: OutputMode
}

/** Lists the test branches still alive in Neon and, with `--delete`, deletes them. Exit 1 while any remains. */
export async function checkTestBranches(
  options: CheckOptions,
  dependencies: CommandDependencies,
) {
  const { terminal, registry } = dependencies
  const printer = createPrinter(terminal.colors)
  const totalSteps = options.deleteBranches ? DELETE_STEP : COMPARE_STEP
  const { api, projectId } = dependencies.connect()
  const entries = await registry.read()
  if (options.mode === "human") terminal.err(printer.header())
  const queryLabel = printer.step(
    QUERY_STEP,
    totalSteps,
    `Consultar las ramas del proyecto ${projectId}`,
  )
  const branches = await withProgress(terminal, options.mode, queryLabel, () =>
    api.listBranches(),
  )
  if (options.mode === "human")
    terminal.err(
      printer.step(
        COMPARE_STEP,
        totalSteps,
        "Comparar con las ramas de prueba registradas",
      ),
    )
  const forgotten = findDeletedRegistrations(branches, entries)
  const found = findLeftoverBranches(branches, entries)
  const deleted = options.deleteBranches
    ? await deleteLeftovers({ leftovers: found, api }, options, dependencies)
    : []

  const goneIds = new Set([...forgotten, ...deleted].map((branch) => branch.id))
  if (goneIds.size > 0)
    await registry.write(entries.filter((entry) => !goneIds.has(entry.id)))
  const leftovers = found.filter((leftover) => !goneIds.has(leftover.branch.id))
  const now = dependencies.now()
  const report: CheckReport = {
    ok: leftovers.length === 0,
    status: leftovers.length === 0 ? "clean" : "leftovers",
    projectId,
    leftovers: describeLeftovers(leftovers, now),
    deleted,
    forgotten: forgotten.map(({ id, name }) => ({ id, name })),
  }
  if (options.mode === "json") terminal.out(JSON.stringify(report))
  else printHumanReport(report, dependencies)
  return report.ok ? EXIT_CODE.clean : EXIT_CODE.leftovers
}

interface DeletionTarget {
  leftovers: readonly LeftoverBranch[]
  api: NeonBranchesApi
}

async function deleteLeftovers(
  { leftovers, api }: DeletionTarget,
  options: CheckOptions,
  dependencies: CommandDependencies,
) {
  const { terminal } = dependencies
  const printer = createPrinter(terminal.colors)
  const selected = selectBranchesToDelete(leftovers, options.requestedIds)
  if (selected.length > 0 && !options.confirmed)
    await confirmDeletion(selected, options, dependencies)
  const deleted: CheckReport["deleted"] = []
  for (const [index, { branch }] of selected.entries()) {
    const label = printer.step(
      DELETE_STEP,
      DELETE_STEP,
      `Borrar ${branch.name} (${index + 1}/${selected.length})`,
    )
    await withProgress(terminal, options.mode, label, () =>
      api.deleteBranch(branch.id),
    )
    deleted.push({ id: branch.id, name: branch.name })
    if (options.mode === "human")
      terminal.err(
        printer.status("done", `${branch.name} (${branch.id}) borrada.`),
      )
  }
  return deleted
}

async function confirmDeletion(
  selected: readonly LeftoverBranch[],
  options: CheckOptions,
  { terminal, now }: CommandDependencies,
) {
  if (!options.canPrompt) {
    throw new UsageError(
      "confirmation_required",
      `Para borrar sin preguntar, agregá --yes: ${CHECK_COMMAND} --delete --yes`,
    )
  }
  const printer = createPrinter(terminal.colors)
  for (const leftover of describeLeftovers(selected, now()))
    terminal.err(printer.leftover(leftover, now()))
  const subject =
    selected.length === 1 ? "esta rama" : `estas ${selected.length} ramas`
  if (!(await terminal.confirm(`¿Borrar ${subject} de Neon? [s/N] `)))
    throw new CancelledError()
}

function printHumanReport(
  report: CheckReport,
  { terminal, now }: CommandDependencies,
) {
  const printer = createPrinter(terminal.colors)
  for (const entry of report.forgotten)
    terminal.err(printer.status("skipped", forgottenLine(entry)))
  for (const leftover of report.leftovers)
    terminal.out(printer.leftover(leftover, now()))
  if (report.ok) {
    terminal.out(printer.summary("done", "No quedan ramas de prueba en Neon."))
    return
  }
  const count = report.leftovers.length
  const remaining = count === 1 ? "Queda 1 rama" : `Quedan ${count} ramas`
  terminal.out(
    printer.summary(
      "error",
      `${remaining} de prueba en Neon. Borralas al terminar de probar.`,
    ),
  )
}
