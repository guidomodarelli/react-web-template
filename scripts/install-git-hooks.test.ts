// @vitest-environment node
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, expect, it } from "vitest"

const script = fileURLToPath(new URL("./install-git-hooks.ts", import.meta.url))
const repositories: string[] = []

/**
 * Entorno sin las variables `GIT_*` que git define al correr un hook (como `GIT_DIR` en un worktree): heredadas, los
 * comandos de git de la prueba apuntarían al repositorio que corre el pre-push y no al temporal.
 */
const isolatedEnvironment: NodeJS.ProcessEnv = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  ),
  NODE_ENV: "test",
}

afterEach(() => {
  for (const repository of repositories.splice(0))
    rmSync(repository, { recursive: true, force: true })
})

function createRepository() {
  const repository = mkdtempSync(join(tmpdir(), "git-hooks-"))
  repositories.push(repository)
  spawnSync("git", ["init", "--quiet"], {
    cwd: repository,
    env: isolatedEnvironment,
  })
  return repository
}

function readHooksPath(repository: string) {
  return spawnSync("git", ["config", "--local", "core.hooksPath"], {
    cwd: repository,
    encoding: "utf8",
    env: isolatedEnvironment,
  }).stdout.trim()
}

function runInstaller(
  repository: string,
  environment: Partial<NodeJS.ProcessEnv>,
) {
  return spawnSync("bun", [script], {
    cwd: repository,
    encoding: "utf8",
    env: { ...isolatedEnvironment, CI: "", GIT_HOOKS: "", ...environment },
  })
}

it("points the repository hooks to .githooks", () => {
  const repository = createRepository()

  const result = runInstaller(repository, {})

  expect(result.status).toBe(0)
  expect(readHooksPath(repository)).toBe(".githooks")
})

it.each([{ CI: "true" }, { GIT_HOOKS: "0" }])(
  "leaves the hooks untouched with %o",
  (environment) => {
    const repository = createRepository()

    const result = runInstaller(repository, environment)

    expect(result.status).toBe(0)
    expect(readHooksPath(repository)).toBe("")
  },
)
