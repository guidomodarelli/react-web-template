/** Prefix shared by every Neon branch an agent creates for testing, so any machine can recognize them. */
export const TEST_BRANCH_PREFIX = "agent-"

/** Default lifetime of a test branch. Neon deletes it on its own when it expires. */
export const DEFAULT_TEST_BRANCH_TTL = "4h"

export const MINUTES_PER_HOUR = 60

export const MINUTES_PER_DAY = 1440

export const MIN_TEST_BRANCH_TTL_MINUTES = 10

/** Neon rejects expirations further than 30 days away. */
export const MAX_TEST_BRANCH_TTL_DAYS = 30

export const MAX_REASON_SLUG_LENGTH = 40

/** Longest piece of user input echoed back in an error message. */
export const MAX_ECHOED_INPUT_LENGTH = 40

/** Local registry of the branches created or registered from this checkout. `.data/` is git-ignored. */
export const REGISTRY_PATH = ".data/neon-test-branches.json"

export const NEON_API_BASE_URL = "https://console.neon.tech/api/v2"

export const NEON_API_KEY_VARIABLE = "NEON_API_KEY"

export const NEON_PROJECT_ID_VARIABLE = "NEON_PROJECT_ID"

export const CHECK_COMMAND = "bun run db:branch:check"

export const EXIT_CODE = {
  clean: 0,
  leftovers: 1,
  usage: 2,
  neonUnavailable: 3,
  cancelled: 130,
} as const
