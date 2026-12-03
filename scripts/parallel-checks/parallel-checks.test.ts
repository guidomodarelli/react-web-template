// @vitest-environment node
import { readFileSync } from "node:fs"
import { stripVTControlCharacters } from "node:util"
import { describe, expect, it } from "vitest"
import { formatDuration, renderStepLine, renderSummary } from "./report"
import { runCommandsInParallel, type ParallelCommand } from "./run-commands"

const HAS_ESCAPE = /\u001b\[/u
const WORKER_EXIT_DEADLINE_MS = 5_000
const POLL_INTERVAL_MS = 50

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
  const workerPid = Number(/worker:(\d+)/u.exec(output)?.[1] ?? 0)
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

  it("cuenta como fallido, con el motivo, un comando que no arranca", async () => {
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
      /parallel-checks:spawn failed for «missing» \(comando-que-no-existe-en-ningun-path\)/u,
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
      `el comando no informó el pid del worker: ${finished.output}`,
    ).toBeGreaterThan(0)
    expect(
      gone,
      `el worker ${String(workerPid)} siguió vivo después de cancelar`,
    ).toBe(true)
  })
})
