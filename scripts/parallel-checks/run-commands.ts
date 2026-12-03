/**
 * Corre varios comandos a la vez, cada uno en su proceso, y junta su salida para mostrarla entera cuando
 * termina: así la salida de dos comandos nunca se mezcla línea a línea.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"

const IS_WINDOWS = process.platform === "win32"

export type ParallelCommand = {
  /** Identificador estable, para los mensajes de error. */
  id: string
  /** Texto que ve la persona en el progreso y el resumen. */
  label: string
  command: string
  args: readonly string[]
}

export type FinishedCommand = {
  command: ParallelCommand
  /** Salió con 0 y no lo cortó una cancelación. */
  passed: boolean
  /**
   * Lo cortó `cancel()` antes de cerrar. Su proceso principal puede haber salido con 0 antes de la cancelación
   * (un descendiente seguía con su salida abierta), así que el código de salida solo no alcanza para saberlo.
   */
  cancelled: boolean
  /** `null` si el proceso no arrancó o lo cortó una señal. */
  exitCode: number | null
  durationMs: number
  output: string
}

export type ParallelRun = {
  done: Promise<FinishedCommand[]>
  /** Corta los comandos que siguen corriendo junto con los procesos que abrieron. */
  cancel: () => void
}

/**
 * Lanza todos los comandos a la vez y avisa con `onFinish` cuando termina cada uno. `done` resuelve con los
 * resultados en el orden de `commands`, nunca rechaza: un comando que no arranca cuenta como fallido.
 */
export function runCommandsInParallel(
  commands: readonly ParallelCommand[],
  {
    cwd,
    env,
    onFinish,
  }: {
    cwd: string
    env: NodeJS.ProcessEnv
    onFinish?: (finished: FinishedCommand) => void
  },
): ParallelRun {
  const running = new Set<ChildProcess>()
  const cancelledChildren = new WeakSet<ChildProcess>()
  const runs = commands.map(
    (command) =>
      new Promise<FinishedCommand>((resolve) => {
        const startedAt = performance.now()
        const chunks: Buffer[] = []
        // En Unix cada comando abre su propio grupo de procesos, para que cancelar alcance también a sus hijos
        // (los workers de Vitest, el linter). La salida va por pipes, así que `detached` no cambia la herencia de
        // stdio, y Ctrl+C solo le llega al script, que corta los grupos. En Windows no hace falta (taskkill /T
        // recorre el árbol) y `detached` abriría una consola nueva.
        const child = spawn(command.command, command.args, {
          cwd,
          env,
          stdio: ["ignore", "pipe", "pipe"],
          detached: !IS_WINDOWS,
          windowsHide: true,
        })
        running.add(child)
        child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk))
        child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk))
        let settled = false
        const finish = (exitCode: number | null, extraOutput = "") => {
          if (settled) return
          settled = true
          running.delete(child)
          const cancelled = cancelledChildren.has(child)
          const finished = {
            command,
            passed: exitCode === 0 && !cancelled,
            cancelled,
            exitCode,
            durationMs: performance.now() - startedAt,
            output: Buffer.concat(chunks).toString("utf8") + extraOutput,
          }
          onFinish?.(finished)
          resolve(finished)
        }
        child.once("error", (spawnError) => {
          finish(
            null,
            `\n${spawnFailureMessage(command, spawnError.message)}\n`,
          )
        })
        child.once("close", (exitCode) => {
          finish(exitCode)
        })
      }),
  )
  return {
    done: Promise.all(runs),
    cancel: () => {
      for (const child of running) {
        cancelledChildren.add(child)
        killProcessTree(child)
      }
    },
  }
}

/**
 * Termina un proceso con sus descendientes: en Windows con `taskkill /T`; en Unix mandando SIGTERM a todo su
 * grupo de procesos (pid negativo).
 *
 * En Unix se señala el grupo aunque el proceso principal ya haya salido: un descendiente que hereda su stdout o
 * su stderr deja el comando sin `close` (sigue en `running`) y, si se lo salteara, quedaría vivo y `done` no
 * resolvería nunca. El grupo sigue existiendo mientras quede un miembro, así que la señal lo alcanza. En Windows
 * `taskkill /T` recorre el árbol desde un proceso vivo: con el principal ya terminado no hay árbol que recorrer y
 * su pid podría ser de otro proceso.
 */
export function killProcessTree(child: ChildProcess) {
  if (child.pid === undefined) return
  if (IS_WINDOWS) {
    if (child.exitCode !== null || child.signalCode !== null) return
    spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], {
      stdio: "ignore",
      windowsHide: true,
    })
    return
  }
  try {
    process.kill(-child.pid, "SIGTERM")
  } catch (killError) {
    // ESRCH: el grupo ya no tiene procesos. Cualquier otro error se informa con su contexto.
    if ((killError as NodeJS.ErrnoException).code !== "ESRCH")
      throw new Error(
        killFailureMessage(
          child.pid,
          (killError as NodeJS.ErrnoException).code ?? "sin código",
        ),
        { cause: killError },
      )
  }
}

/** Diagnóstico de un comando que no se pudo lanzar, con el formato de los controles del proyecto. */
export function spawnFailureMessage(command: ParallelCommand, reason: string) {
  const commandLine = [command.command, ...command.args].join(" ")
  return (
    `ERROR: parallel-checks no pudo lanzar «${command.id}» (${commandLine}): ${reason}. ` +
    "POR QUÉ: sin ese chequeo la validación no puede confirmar que el cambio esté bien, así que cuenta como fallido. " +
    `CÓMO: comprobá que \`${command.command}\` esté instalado y en el PATH (para bun, la versión de .bun-version) ` +
    `y corré \`${commandLine}\` a mano para ver su error.`
  )
}

/** Diagnóstico de una cancelación que no pudo cortar el grupo de procesos de un comando. */
export function killFailureMessage(pid: number, code: string) {
  return (
    `ERROR: parallel-checks no pudo cortar el grupo de procesos ${String(pid)} (${code}). ` +
    "POR QUÉ: sus procesos pueden seguir corriendo después de cancelar la validación. " +
    `CÓMO: listá los procesos del grupo con \`ps -o pid,cmd -g ${String(pid)}\` y terminalos con \`kill -TERM -${String(pid)}\`.`
  )
}
