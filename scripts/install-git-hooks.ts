import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { styleText } from "node:util"

const HOOKS_DIRECTORY = ".githooks"

/**
 * Apunta `core.hooksPath` del repositorio a `.githooks` para habilitar el pre-push sin dependencias.
 * Se omite en CI, en instalaciones de producción, con `GIT_HOOKS=0` y fuera de un checkout de Git.
 */
function installGitHooks() {
  if (
    process.env.CI ||
    process.env.NODE_ENV === "production" ||
    process.env.GIT_HOOKS === "0" ||
    !existsSync(".git")
  )
    return
  const result = spawnSync(
    "git",
    ["config", "core.hooksPath", HOOKS_DIRECTORY],
    { encoding: "utf8" },
  )
  if (result.status !== 0) {
    console.error(
      styleText(
        "red",
        `Error · No se pudieron habilitar los hooks de ${HOOKS_DIRECTORY}: git config terminó con código ${String(result.status)}.`,
      ),
    )
    process.exitCode = 1
  }
}

installGitHooks()
