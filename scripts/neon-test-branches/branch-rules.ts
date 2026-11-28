import {
  MAX_ECHOED_INPUT_LENGTH,
  MAX_REASON_SLUG_LENGTH,
  MAX_TEST_BRANCH_TTL_DAYS,
  MIN_TEST_BRANCH_TTL_MINUTES,
  MINUTES_PER_DAY,
  MINUTES_PER_HOUR,
  TEST_BRANCH_PREFIX,
} from "./constants"

/** Branch fields the scripts read from the Neon API. */
export interface NeonBranch {
  id: string
  name: string
  default: boolean
  primary?: boolean
  protected?: boolean
  created_at: string
  expires_at?: string
  /** Branch it was created from. Neon refuses to delete a branch that still has children. */
  parent_id?: string
}

/** A test branch created or registered from this checkout. */
export interface RegisteredBranch {
  id: string
  name: string
  projectId: string
  reason: string
  registeredAt: string
  /** Local deadline chosen with `--ttl`. It is a reminder, not a Neon expiration: Neon may never delete the branch. */
  deadlineAt: string
}

export type LeftoverSource = "registered" | "prefix"

export interface LeftoverBranch {
  branch: NeonBranch
  source: LeftoverSource
  /** Expiration Neon itself enforces, or `undefined` when the branch has none. */
  expiresAt: string | undefined
  /** Local deadline from the registry, only for registered branches. */
  deadlineAt: string | undefined
}

/** Wrong arguments, configuration or a refused action. Its code is stable for `--json` readers. */
export class UsageError extends Error {
  readonly code: string
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "UsageError"
    this.code = code
  }
}

/**
 * Instants are `Date` values: TypeScript 5.9 ships no Temporal types and Vitest also runs these scripts on
 * Node 22, which has no Temporal. Move to `Temporal.Instant` once both support it.
 */
const MS_PER_MINUTE = 60_000

/** Instant `minutes` after `instant`. */
export function addMinutes(instant: Date, minutes: number) {
  return new Date(instant.getTime() + minutes * MS_PER_MINUTE)
}

const TTL_PATTERN = /^(\d{1,4})([mhd])$/
const TTL_UNIT_MINUTES = {
  m: 1,
  h: MINUTES_PER_HOUR,
  d: MINUTES_PER_DAY,
} as const
const DATE_PART_DIGITS = 2

/** Shortens user input before it is echoed in an error message. */
export function echoInput(input: string) {
  return input.slice(0, MAX_ECHOED_INPUT_LENGTH)
}

/** Parses a lifetime such as `30m`, `4h` or `2d` into minutes within the range Neon accepts. */
export function parseTtlMinutes(rawTtl: string) {
  const match = TTL_PATTERN.exec(rawTtl.trim())
  if (!match)
    throw new UsageError(
      "invalid_ttl",
      `Indicá la duración como 30m, 4h o 2d (recibí «${echoInput(rawTtl)}»).`,
    )
  const minutes =
    Number(match[1]) *
    TTL_UNIT_MINUTES[match[2] as keyof typeof TTL_UNIT_MINUTES]
  if (
    minutes < MIN_TEST_BRANCH_TTL_MINUTES ||
    minutes > MAX_TEST_BRANCH_TTL_DAYS * MINUTES_PER_DAY
  ) {
    throw new UsageError(
      "ttl_out_of_range",
      `La duración debe estar entre ${MIN_TEST_BRANCH_TTL_MINUTES}m y ${MAX_TEST_BRANCH_TTL_DAYS}d.`,
    )
  }
  return minutes
}

/** Builds `agent-<yyyymmdd>-<hhmm>-<reason>` in UTC, keeping only lowercase ASCII letters, digits and dashes. */
export function buildTestBranchName(reason: string, now: Date) {
  const words = reason
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]/)
    .filter(Boolean)
  const slug = words
    .join("-")
    .slice(0, MAX_REASON_SLUG_LENGTH)
    .replace(/-$/, "")
  if (!slug)
    throw new UsageError(
      "missing_reason",
      "Indicá el motivo de la prueba, por ejemplo: bun run db:branch:create migracion-pagos",
    )
  const date = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`
  return `${TEST_BRANCH_PREFIX}${date}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}-${slug}`
}

function pad(value: number) {
  return String(value).padStart(DATE_PART_DIGITS, "0")
}

/** Neon marks the production branch as default and primary. The scripts never delete it or a protected branch. */
export function isProtectedBranch(branch: NeonBranch) {
  return branch.default || branch.primary === true || branch.protected === true
}

/**
 * Returns the test branches that still exist: the ones registered from this checkout and any other one
 * with the agent prefix. Protected branches never count, even when they were registered by mistake.
 */
export function findLeftoverBranches(
  branches: readonly NeonBranch[],
  registry: readonly RegisteredBranch[],
) {
  const registeredById = new Map(registry.map((entry) => [entry.id, entry]))
  const leftovers: LeftoverBranch[] = []
  for (const branch of branches) {
    if (isProtectedBranch(branch)) continue
    const registered = registeredById.get(branch.id)
    if (registered)
      leftovers.push({
        branch,
        source: "registered",
        expiresAt: branch.expires_at,
        deadlineAt: registered.deadlineAt,
      })
    else if (branch.name.startsWith(TEST_BRANCH_PREFIX))
      leftovers.push({
        branch,
        source: "prefix",
        expiresAt: branch.expires_at,
        deadlineAt: undefined,
      })
  }
  return leftovers.sort((first, second) =>
    first.branch.created_at.localeCompare(second.branch.created_at),
  )
}

/** Registered entries whose branch no longer exists in Neon, so the registry can forget them. */
export function findDeletedRegistrations(
  branches: readonly NeonBranch[],
  registry: readonly RegisteredBranch[],
) {
  const existingIds = new Set(branches.map((branch) => branch.id))
  return registry.filter((entry) => !existingIds.has(entry.id))
}

/** Picks the leftovers to delete, optionally limited to the requested ids. Unknown ids are a usage error. */
export function selectBranchesToDelete(
  leftovers: readonly LeftoverBranch[],
  requestedIds: readonly string[],
) {
  if (requestedIds.length === 0) return [...leftovers]
  const leftoverIds = new Set(leftovers.map((leftover) => leftover.branch.id))
  const unknownId = requestedIds.find((branchId) => !leftoverIds.has(branchId))
  if (unknownId) {
    throw new UsageError(
      "branch_not_deletable",
      `La rama ${echoInput(unknownId)} no es una rama de prueba registrada ni con el prefijo ${TEST_BRANCH_PREFIX}. No se borra.`,
    )
  }
  return leftovers.filter((leftover) =>
    requestedIds.includes(leftover.branch.id),
  )
}

/**
 * Orders the branches to delete so children go before their parents: Neon refuses to delete a branch with
 * children. Depth is computed over every branch of the project, so a grandchild goes first even when its
 * parent is not selected.
 */
export function orderLeavesFirst<Item extends { branch: NeonBranch }>(
  selected: readonly Item[],
  branches: readonly NeonBranch[],
) {
  const parentById = new Map(
    branches.map((branch) => [branch.id, branch.parent_id]),
  )
  const depthOf = (branchId: string) => {
    const visited = new Set<string>()
    let depth = 0
    for (
      let parentId = parentById.get(branchId);
      parentId !== undefined && !visited.has(parentId);
      parentId = parentById.get(parentId)
    ) {
      visited.add(parentId)
      depth++
    }
    return depth
  }
  return [...selected].sort(
    (first, second) => depthOf(second.branch.id) - depthOf(first.branch.id),
  )
}

/** Exact command an agent or a person runs to delete one leftover branch. */
export function buildDeleteCommand(checkCommand: string, branchId: string) {
  return `${checkCommand} --delete --branch ${branchId} --yes`
}

/** Whole minutes from `from` until `to`, never negative. */
export function minutesBetween(from: Date, to: Date) {
  return Math.max(
    0,
    Math.floor((to.getTime() - from.getTime()) / MS_PER_MINUTE),
  )
}

/** Human-readable span such as `3 min`, `2 h 5 min` or `4 d 1 h`. */
export function formatMinutes(totalMinutes: number) {
  const days = Math.floor(totalMinutes / MINUTES_PER_DAY)
  const hours = Math.floor((totalMinutes % MINUTES_PER_DAY) / MINUTES_PER_HOUR)
  const minutes = totalMinutes % MINUTES_PER_HOUR
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`
  return `${minutes} min`
}
