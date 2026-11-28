import type { NeonBranchesApi } from "./neon-api"
import type { BranchRegistry } from "./registry"

/** Terminal port: the CLI wires the real process streams, tests capture the lines. */
export interface CommandTerminal {
  out(text: string): void
  err(text: string): void
  colors: boolean
  canPrompt: boolean
  progress(label: string): () => void
  confirm(question: string): Promise<boolean>
}

export interface CommandDependencies {
  connect(): { api: NeonBranchesApi; projectId: string }
  registry: BranchRegistry
  now(): Date
  terminal: CommandTerminal
}

/** Output mode chosen by `--json`: one document on stdout, or lines for people. */
export type OutputMode = "json" | "human"

/** Thrown when the person declines a confirmation, so nothing was changed. */
export class CancelledError extends Error {
  constructor() {
    super("Cancelado por la persona.")
    this.name = "CancelledError"
  }
}

/** Shows a step with its spinner while `task` runs. In JSON mode nothing is drawn. */
export async function withProgress<Result>(
  terminal: CommandTerminal,
  mode: OutputMode,
  label: string,
  task: () => Promise<Result>,
) {
  const stop = mode === "json" ? () => {} : terminal.progress(label)
  try {
    return await task()
  } finally {
    stop()
  }
}
