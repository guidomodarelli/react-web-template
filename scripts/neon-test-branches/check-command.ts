import { setTimeout as delay } from "node:timers/promises"
import {
  findDeletedRegistrations,
  findLeftoverBranches,
  orderLeavesFirst,
  selectBranchesToDelete,
  UsageError,
  type LeftoverBranch,
  type NeonBranch,
} from "./branch-rules"
import {
  CancelledError,
  DEFAULT_DELETION_WAIT,
  withProgress,
  type CommandDependencies,
  type DeletionWait,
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

interface DeletionOutcome {
  deleted: CheckReport["deleted"]
  pending: CheckReport["pending"]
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
  // The registry may hold branches of other Neon projects; only this project's entries are compared and pruned.
  const entries = (await registry.read()).filter(
    (entry) => entry.projectId === projectId,
  )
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
  const { deleted, pending }: DeletionOutcome = options.deleteBranches
    ? await deleteLeftovers(
        { leftovers: found, branches, api },
        options,
        dependencies,
      )
    : { deleted: [], pending: [] }

  const goneIds = new Set([...forgotten, ...deleted].map((branch) => branch.id))
  if (goneIds.size > 0)
    await registry.update((current) =>
      current.filter(
        (entry) => entry.projectId !== projectId || !goneIds.has(entry.id),
      ),
    )
  const leftovers = found.filter((leftover) => !goneIds.has(leftover.branch.id))
  const now = dependencies.now()
  const report: CheckReport = {
    ok: leftovers.length === 0,
    status: leftovers.length === 0 ? "clean" : "leftovers",
    projectId,
    leftovers: describeLeftovers(leftovers, now),
    deleted,
    pending,
    forgotten: forgotten.map(({ id, name }) => ({ id, name })),
  }
  if (options.mode === "json") terminal.out(JSON.stringify(report))
  else printHumanReport(report, dependencies)
  return report.ok ? EXIT_CODE.clean : EXIT_CODE.leftovers
}

interface DeletionTarget {
  leftovers: readonly LeftoverBranch[]
  branches: readonly NeonBranch[]
  api: NeonBranchesApi
}

/** Polls Neon until the branch no longer exists. Returns false if it is still there after every attempt. */
async function waitUntilDeleted(
  api: NeonBranchesApi,
  branchId: string,
  { attempts, intervalMs }: DeletionWait,
) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if ((await api.getBranch(branchId)) === null) return true
    await delay(intervalMs)
  }
  return (await api.getBranch(branchId)) === null
}

async function deleteLeftovers(
  { leftovers, branches, api }: DeletionTarget,
  options: CheckOptions,
  dependencies: CommandDependencies,
): Promise<DeletionOutcome> {
  const { terminal } = dependencies
  const printer = createPrinter(terminal.colors)
  const selected = orderLeavesFirst(
    selectBranchesToDelete(leftovers, options.requestedIds),
    branches,
  )
  if (selected.length > 0 && !options.confirmed)
    await confirmDeletion(selected, options, dependencies)
  const outcome: DeletionOutcome = { deleted: [], pending: [] }
  const wait = dependencies.deletionWait ?? DEFAULT_DELETION_WAIT
  for (const [index, { branch }] of selected.entries()) {
    const label = printer.step(
      DELETE_STEP,
      DELETE_STEP,
      `Borrar ${branch.name} (${index + 1}/${selected.length})`,
    )
    // Neon answers the DELETE before the branch is gone, so the registry keeps it until Neon confirms the absence.
    const gone = await withProgress(terminal, options.mode, label, async () => {
      await api.deleteBranch(branch.id)
      return waitUntilDeleted(api, branch.id, wait)
    })
    const summary = { id: branch.id, name: branch.name }
    if (gone) outcome.deleted.push(summary)
    else outcome.pending.push(summary)
    if (options.mode === "human")
      terminal.err(
        gone
          ? printer.status("done", `${branch.name} (${branch.id}) borrada.`)
          : printer.status(
              "warning",
              `Neon todavía está borrando ${branch.name} (${branch.id}). Volvé a correr ${CHECK_COMMAND}.`,
            ),
      )
  }
  return outcome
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
