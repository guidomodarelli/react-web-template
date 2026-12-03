// @vitest-environment node
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { stripVTControlCharacters } from "node:util"
import { describe, expect, it } from "vitest"
import { createTemporaryDataDirectory } from "../data-storage"
import { CANCEL_EXIT_CODES } from "./cancellation"
import { formatDuration, renderStepLine, renderSummary } from "./report"
import {
  killFailureMessage,
  runCommandsInParallel,
  type ParallelCommand,
} from "./run-commands"

const HAS_ESCAPE = /\u001b\[/u
const WORKER_EXIT_DEADLINE_MS = 5_000
const POLL_INTERVAL_MS = 50
/** Los grupos de procesos y el manejo de SIGTERM existen solo en Unix; en Windows cancelar usa `taskkill /T`. */
const IS_WINDOWS = process.platform === "win32"

/**
 * Script de un comando que abre un worker que queda vivo por su cuenta y escribe su pid en `pidFile`. Con
 * `inheritOutput`, el worker hereda la salida del comando y el comando sale enseguida: su pipe queda abierto.
 */
function spawnsWorkerScript(
  pidFile: string,
  { inheritOutput }: { inheritOutput: boolean },
) {
  return [
    "const { spawn } = require('node:child_process');",
    "const { writeFileSync } = require('node:fs');",
    `const worker = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: ${inheritOutput ? "'inherit'" : "'ignore'"} });`,
    `writeFileSync(${JSON.stringify(pidFile)}, String(worker.pid));`,
    inheritOutput ? "process.exit(0);" : "setInterval(() => {}, 1000);",
  ].join("\n")
}

/**
 * Mensaje de la aserción de un worker que sobrevivió a una cancelación: qué pasó, por qué importa y qué revisar.
 * `waitForWorkerExit` ya lo mató con SIGKILL, así que la prueba no deja procesos colgados.
 */
function workerSurvivedMessage(
  workerPid: number,
  trigger: string,
  fix: string,
) {
  return (
    `ERROR: el worker ${String(workerPid)} siguió vivo después de ${trigger}. ` +
    "POR QUÉ: una validación cancelada que deja procesos huérfanos sigue consumiendo CPU y puede tomar archivos " +
    `de la próxima corrida. CÓMO: ${fix}`
  )
}

/** Espera a que el comando escriba el pid de su worker. */
async function readWorkerPid(pidFile: string) {
  const deadline = Date.now() + WORKER_EXIT_DEADLINE_MS
  let content = ""
  while (!content && Date.now() < deadline) {
    content = await readFile(pidFile, "utf8").catch(() => "")
    if (!content)
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }
  return Number(content)
}

/** Un comando que corre un script de node con el mismo ejecutable que estas pruebas. */
const nodeCommand = (id: string, script: string): ParallelCommand => ({
  id,
  label: id,
  command: process.execPath,
  args: ["-e", script],
})

/**
 * Dice si un proceso sigue vivo. Un zombi ya terminó, pero en un contenedor cuyo PID 1 no recoge huérfanos
 * sigue respondiendo a `kill(pid, 0)`: en Linux se mira su estado en `/proc`; donde no hay `/proc` (Windows,
 * macOS) alcanza con la señal 0.
 */
function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  try {
    return !/^\d+ \(.*\) Z /su.test(
      readFileSync(`/proc/${String(pid)}/stat`, "utf8"),
    )
  } catch {
    return true
  }
}

/**
 * Lee el pid del worker que informó el comando y espera a que termine. Si sigue vivo al vencer el plazo, lo
 * mata para no dejarlo colgado y devuelve que sobrevivió.
 */
async function waitForReportedWorker(output: string) {
  return waitForWorkerExit(Number(/worker:(\d+)/u.exec(output)?.[1] ?? 0))
}

/** Espera a que el worker termine; si sigue vivo al vencer el plazo, lo mata y devuelve que sobrevivió. */
async function waitForWorkerExit(workerPid: number) {
  if (workerPid <= 0) return { workerPid, gone: false }
  const deadline = Date.now() + WORKER_EXIT_DEADLINE_MS
  while (isAlive(workerPid) && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  const gone = !isAlive(workerPid)
  if (!gone) process.kill(workerPid, "SIGKILL")
  return { workerPid, gone }
}

describe("formatDuration", () => {
  it("muestra milisegundos, segundos con coma decimal o minutos", () => {
    expect(
      [850, 12_345, 65_400].map((milliseconds) => formatDuration(milliseconds)),
    ).toEqual(["850 ms", "12,3 s", "1 min 05 s"])
  })
})

const results = [
  { label: "Revisar lint", passed: true, durationMs: 5_700, exitCode: 0 },
  { label: "Ejecutar tests", passed: false, durationMs: 11_000, exitCode: 1 },
]

describe("resumen", () => {
  it("en texto plano no escribe escapes y conserva símbolo, nombre y duración", () => {
    const step = renderStepLine(
      {
        position: 2,
        total: 5,
        label: "Revisar lint",
        passed: true,
        durationMs: 5_700,
      },
      "plain",
    )
    const summary = renderSummary(results, 11_400, "plain")

    expect(step).toBe("[2/5] ✓ Revisar lint · 5,7 s")
    expect(summary).not.toMatch(HAS_ESCAPE)
    expect(summary).toBe(
      [
        "Fallaron (1)",
        "  ✗ Ejecutar tests  11,0 s (código 1)",
        "Pasaron (1)",
        "  ✓ Revisar lint    5,7 s",
        "",
        "✗ 1 de 2 chequeos fallaron 11,4 s en paralelo · 16,7 s sumando cada uno",
      ].join("\n"),
    )
  })

  it("con color pinta la misma información", () => {
    const colored = renderSummary(results, 11_400, "color")

    expect(colored).toMatch(HAS_ESCAPE)
    expect(stripVTControlCharacters(colored)).toBe(
      renderSummary(results, 11_400, "plain"),
    )
  })
})

describe("runCommandsInParallel", () => {
  it("corre los comandos a la vez, junta la salida de cada uno y conserva su código de salida", async () => {
    const finishedOrder: string[] = []
    const startedAt = performance.now()
    const run = runCommandsInParallel(
      [
        nodeCommand("slow", "setTimeout(() => console.log('lenta'), 500)"),
        nodeCommand("failing", "console.error('rota'); process.exit(3)"),
      ],
      {
        cwd: process.cwd(),
        env: process.env,
        onFinish: (finished) => finishedOrder.push(finished.command.id),
      },
    )
    const finished = await run.done
    const wallMs = performance.now() - startedAt

    expect(finishedOrder).toEqual(["failing", "slow"])
    expect(
      finished.map(({ command, passed, exitCode, output }) => ({
        id: command.id,
        passed,
        exitCode,
        output: output.trim(),
      })),
    ).toEqual([
      { id: "slow", passed: true, exitCode: 0, output: "lenta" },
      { id: "failing", passed: false, exitCode: 3, output: "rota" },
    ])
    // En serie tardarían la suma; en paralelo, menos.
    expect(wallMs).toBeLessThan(
      finished.reduce((total, result) => total + result.durationMs, 0),
    )
  })

  it("cuenta como fallido un comando que no arranca y dice qué falló, por qué importa y cómo seguir", async () => {
    const [finished] = await runCommandsInParallel(
      [
        {
          id: "missing",
          label: "Falta",
          command: "comando-que-no-existe-en-ningun-path",
          args: [],
        },
      ],
      { cwd: process.cwd(), env: process.env },
    ).done

    expect(finished).toMatchObject({ passed: false, exitCode: null })
    expect(finished.output).toMatch(
      /^ERROR: parallel-checks no pudo lanzar «missing» \(comando-que-no-existe-en-ningun-path\): .+ POR QUÉ: .+ CÓMO: .*`comando-que-no-existe-en-ningun-path`/mu,
    )
  })

  it("una cancelación que no corta el grupo dice qué falló, por qué importa y cómo seguir", () => {
    expect(killFailureMessage(4321, "EPERM")).toMatch(
      /^ERROR: .*4321 \(EPERM\)\. POR QUÉ: .+ CÓMO: .*kill -TERM -4321/u,
    )
  })

  it("cancel corta los comandos que siguen corriendo y también los procesos que abrieron", async () => {
    // El comando abre un worker que queda vivo por su cuenta, informa su pid y espera, como Vitest o el linter.
    const spawnsWorker = [
      "const { spawn } = require('node:child_process');",
      "const worker = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });",
      "console.log('worker:' + worker.pid);",
      "setInterval(() => {}, 1000);",
    ].join("\n")
    const run = runCommandsInParallel(
      [nodeCommand("with-worker", spawnsWorker)],
      { cwd: process.cwd(), env: process.env },
    )
    setTimeout(run.cancel, 1_000)

    const [finished] = await run.done
    const { workerPid, gone } = await waitForReportedWorker(finished.output)

    expect(finished.passed).toBe(false)
    expect(
      workerPid,
      "ERROR: el comando de prueba no informó el pid de su worker " +
        `(salida: ${finished.output.slice(0, 200)}). POR QUÉ: sin ese pid la prueba no puede comprobar que ` +
        "cancel() cortó los procesos hijos. CÓMO: revisá que el script `spawnsWorker` de " +
        "scripts/parallel-checks/parallel-checks.test.ts imprima `worker:<pid>` antes de quedarse esperando.",
    ).toBeGreaterThan(0)
    expect(
      gone,
      workerSurvivedMessage(
        workerPid,
        "cancel()",
        "revisá killProcessTree en scripts/parallel-checks/run-commands.ts (taskkill /T en Windows, kill(-pid) del grupo en Unix).",
      ),
    ).toBe(true)
  })
})

describe.skipIf(IS_WINDOWS)("cancelación en Unix", () => {
  it("cancel corta el grupo del comando aunque su proceso principal ya haya salido", async () => {
    const directory = await createTemporaryDataDirectory("parallel-checks-")
    try {
      const pidFile = join(directory, "worker.pid")
      const run = runCommandsInParallel(
        [
          nodeCommand(
            "leader-exits",
            spawnsWorkerScript(pidFile, { inheritOutput: true }),
          ),
        ],
        { cwd: process.cwd(), env: process.env },
      )
      const workerPid = await readWorkerPid(pidFile)
      run.cancel()

      const [finished] = await run.done
      const { gone } = await waitForWorkerExit(workerPid)

      // El proceso principal ya había salido con 0: el resultado lo marca igual como cortado y no aprobado.
      expect(finished).toMatchObject({
        exitCode: 0,
        cancelled: true,
        passed: false,
      })
      expect(
        gone,
        workerSurvivedMessage(
          workerPid,
          "cancel() con el proceso principal ya terminado",
          "killProcessTree en scripts/parallel-checks/run-commands.ts tiene que señalar el grupo en Unix aunque el proceso principal haya salido, mientras el comando no cerró.",
        ),
      ).toBe(true)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it("SIGTERM al script corta los comandos con sus procesos hijos y sale con 143", async () => {
    const directory = await createTemporaryDataDirectory("parallel-checks-")
    try {
      const pidFile = join(directory, "worker.pid")
      const moduleUrl = (file: string) =>
        pathToFileURL(join(import.meta.dirname, file)).href
      // Un script mínimo que corre un comando como lo hace check:pre-push y se cancela con las mismas señales.
      const runner = [
        `import { runCommandsInParallel } from ${JSON.stringify(moduleUrl("run-commands.ts"))}`,
        `import { CANCEL_EXIT_CODES, listenForCancellation } from ${JSON.stringify(moduleUrl("cancellation.ts"))}`,
        `const run = runCommandsInParallel([{ id: "with-worker", label: "Con worker", command: ${JSON.stringify(process.execPath)}, args: ["-e", ${JSON.stringify(spawnsWorkerScript(pidFile, { inheritOutput: false }))}] }], { cwd: process.cwd(), env: process.env })`,
        "let cancelledBy",
        "const stopListening = listenForCancellation((signal) => { cancelledBy = signal; run.cancel() })",
        "await run.done",
        "stopListening()",
        "process.exitCode = cancelledBy ? CANCEL_EXIT_CODES[cancelledBy] : 1",
      ].join("\n")
      const script = spawn("bun", ["-e", runner], { stdio: "ignore" })
      const exited = new Promise<number | null>((resolve) =>
        script.once("close", (exitCode) => {
          resolve(exitCode)
        }),
      )
      const workerPid = await readWorkerPid(pidFile)
      script.kill("SIGTERM")

      const exitCode = await exited
      const { gone } = await waitForWorkerExit(workerPid)

      expect(
        exitCode,
        "ERROR: el script no salió con 143 tras SIGTERM. POR QUÉ: un gestor de procesos que lo cancela no sabe si " +
          "la validación se cortó o falló. CÓMO: usá CANCEL_EXIT_CODES de scripts/parallel-checks/cancellation.ts " +
          "como código de salida de la señal recibida.",
      ).toBe(CANCEL_EXIT_CODES.SIGTERM)
      expect(
        gone,
        workerSurvivedMessage(
          workerPid,
          "mandarle SIGTERM al script",
          "revisá que listenForCancellation (scripts/parallel-checks/cancellation.ts) escuche SIGTERM y llame a run.cancel().",
        ),
      ).toBe(true)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
