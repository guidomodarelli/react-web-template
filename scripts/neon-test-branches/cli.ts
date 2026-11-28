import { existsSync } from "node:fs"
import { createInterface } from "node:readline/promises"
import {
  canPromptPerson,
  isUnderAgent,
  restoreCursor,
  showProgress,
  supportsColor,
} from "../terminal"
import { UsageError } from "./branch-rules"
import {
  EXIT_CODE,
  NEON_API_KEY_VARIABLE,
  NEON_PROJECT_ID_VARIABLE,
  REGISTRY_PATH,
} from "./constants"
import { createNeonBranchesApi } from "./neon-api"
import { createFileRegistry } from "./registry"
import { runTestBranchesCommand } from "./run"

// Bun skips `.env.local` when NODE_ENV is `test`, so the files are loaded explicitly. The first file wins.
for (const envFile of [".env.local", ".env"]) {
  if (existsSync(envFile)) process.loadEnvFile(envFile)
}

const PROJECT_ID_PATTERN = /^[a-z0-9-]{1,60}$/
const CONFIRM_ANSWERS = new Set(["s", "si", "sí", "y", "yes"])
const DECLINE_ANSWERS = new Set(["", "n", "no"])
// Claude Code runs commands in a pseudo-terminal, so a TTY there does not mean a person can answer.
const isAgent = isUnderAgent()
const colors = supportsColor(process.stderr, process.env) && !isAgent

function connect() {
  const apiKey = process.env[NEON_API_KEY_VARIABLE]
  const projectId = process.env[NEON_PROJECT_ID_VARIABLE]
  if (!apiKey || !projectId) {
    const missing = [
      apiKey ? "" : NEON_API_KEY_VARIABLE,
      projectId ? "" : NEON_PROJECT_ID_VARIABLE,
    ].filter(Boolean)
    throw new UsageError(
      "missing_configuration",
      `Completá ${missing.join(" y ")} en .env.local. La clave se crea en Neon → Account settings → API keys.`,
    )
  }
  if (!PROJECT_ID_PATTERN.test(projectId)) {
    throw new UsageError(
      "invalid_configuration",
      `${NEON_PROJECT_ID_VARIABLE} debe tener solo minúsculas, números y guiones.`,
    )
  }
  return { api: createNeonBranchesApi(apiKey, projectId), projectId }
}

/** Yes/no question on stderr. Enter or Ctrl+C keep the safe answer: no. */
async function confirm(question: string) {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stderr,
  })
  const controller = new AbortController()
  prompt.once("SIGINT", () => controller.abort())
  try {
    for (;;) {
      const answer = (
        await prompt.question(question, { signal: controller.signal })
      )
        .trim()
        .toLowerCase()
      if (CONFIRM_ANSWERS.has(answer)) return true
      if (DECLINE_ANSWERS.has(answer)) return false
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return false
    throw error
  } finally {
    prompt.close()
  }
}

function progress(label: string) {
  if (!colors) {
    process.stderr.write(label + "\n")
    return () => {}
  }
  const stop = showProgress(label, process.stderr)
  return () => {
    stop()
    process.stderr.write(label + "\n")
  }
}

process.once("SIGINT", () => {
  // Requests already sent to Neon may still complete; the next check reports what is left.
  restoreCursor(process.stderr)
  process.stderr.write("\nCancelado.\n")
  process.exit(EXIT_CODE.cancelled)
})

process.exitCode = await runTestBranchesCommand(process.argv.slice(2), {
  connect,
  registry: createFileRegistry(REGISTRY_PATH),
  now: () => new Date(),
  terminal: {
    out: (text) => process.stdout.write(text + "\n"),
    err: (text) => process.stderr.write(text + "\n"),
    colors,
    canPrompt: canPromptPerson(),
    progress,
    confirm,
  },
})
