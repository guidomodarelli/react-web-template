// @vitest-environment node
import { execFile } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { afterEach, expect, it } from "vitest"
import {
  buildTestBranchName,
  parseTtlMinutes,
  UsageError,
  type NeonBranch,
  type RegisteredBranch,
} from "./branch-rules"
import {
  createNeonBranchesApi,
  NeonApiError,
  NeonUnexpectedResponseError,
  type NeonBranchesApi,
} from "./neon-api"
import {
  createFileRegistry,
  removeOrphanLock,
  type RegistryLockOptions,
} from "./registry"
import { runTestBranchesCommand, type CommandTerminal } from "./run"

const runCommand = promisify(execFile)
const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})
const PROJECT_ID = "proyecto-ensayo-123"
const API_KEY = "clave-sintetica-que-no-debe-aparecer"
const NOW = new Date("2026-11-28T15:30:00Z")
const FAST_DELETION_WAIT = { attempts: 3, intervalMs: 1 }
const ANSI_PATTERN = /\u001b\[[0-9;?]*[A-Za-z]/g

const productionBranch: NeonBranch = {
  id: "br-produccion-1",
  name: "production",
  default: true,
  primary: true,
  protected: false,
  created_at: "2026-11-21T13:19:22Z",
}
const userBranch: NeonBranch = {
  id: "br-usuario-2",
  name: "import-casa-ensayo",
  default: false,
  created_at: "2026-11-25T15:53:22Z",
}
const registeredBranch: NeonBranch = {
  id: "br-registrada-3",
  name: "migracion-a-mano",
  default: false,
  created_at: "2026-11-28T13:00:00Z",
}
const prefixedBranch: NeonBranch = {
  id: "br-prefijo-4",
  name: "agent-20261128-1400-otra-maquina",
  default: false,
  created_at: "2026-11-28T14:00:00Z",
  expires_at: "2026-11-28T15:00:00Z",
}

function registration(
  branch: NeonBranch,
  projectId = PROJECT_ID,
): RegisteredBranch {
  return {
    id: branch.id,
    name: branch.name,
    projectId,
    reason: "ensayo",
    registeredAt: branch.created_at,
    deadlineAt: "2026-11-28T17:00:00Z",
  }
}

/**
 * In-memory Neon port that records every deletion and creation. Like Neon, a deleted branch stays visible
 * for `deletionLookups` more reads before it disappears.
 */
function createInMemoryNeon(
  initialBranches: NeonBranch[],
  deletionLookups = 0,
) {
  const branches = [...initialBranches]
  const deletedIds: string[] = []
  const remainingLookups = new Map<string, number>()
  const removeBranch = (branchId: string) =>
    branches.splice(
      branches.findIndex((branch) => branch.id === branchId),
      1,
    )
  const api: NeonBranchesApi = {
    listBranches: async () => [...branches],
    getBranch: async (branchId) => {
      const remaining = remainingLookups.get(branchId)
      if (remaining === 0) {
        remainingLookups.delete(branchId)
        removeBranch(branchId)
      } else if (remaining !== undefined)
        remainingLookups.set(branchId, remaining - 1)
      return branches.find((branch) => branch.id === branchId) ?? null
    },
    createBranch: async (name, expiresAt) => {
      const branch = {
        id: "br-nueva-9",
        name,
        default: false,
        created_at: NOW.toISOString(),
        expires_at: expiresAt,
      }
      branches.push(branch)
      return branch
    },
    deleteBranch: async (branchId) => {
      deletedIds.push(branchId)
      if (deletionLookups === 0) removeBranch(branchId)
      else remainingLookups.set(branchId, deletionLookups)
    },
  }
  return { api, branches, deletedIds }
}

function createCapturingTerminal(
  options: Partial<Pick<CommandTerminal, "colors" | "canPrompt">> & {
    answer?: boolean
  } = {},
) {
  const stdout: string[] = []
  const stderr: string[] = []
  const questions: string[] = []
  const terminal: CommandTerminal = {
    out: (text) => stdout.push(text),
    err: (text) => stderr.push(text),
    colors: options.colors ?? false,
    canPrompt: options.canPrompt ?? false,
    progress: (label) => {
      stderr.push(label)
      return () => {}
    },
    confirm: async (question) => {
      questions.push(question)
      return options.answer ?? false
    },
  }
  return { terminal, stdout, stderr, questions }
}

interface SetupOptions {
  deletionLookups?: number
  lockOptions?: RegistryLockOptions
}

async function setup(
  branches: NeonBranch[],
  registered: RegisteredBranch[] = [],
  { deletionLookups = 0, lockOptions = {} }: SetupOptions = {},
) {
  const directory = await mkdtemp(join(tmpdir(), "neon-branches-"))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  const registryPath = join(directory, ".data", "neon-test-branches.json")
  const registry = createFileRegistry(registryPath, lockOptions)
  if (registered.length > 0) await registry.update(() => registered)
  const neon = createInMemoryNeon(branches, deletionLookups)
  const run = (argv: string[], terminal: CommandTerminal) =>
    runTestBranchesCommand(argv, {
      connect: () => ({ api: neon.api, projectId: PROJECT_ID }),
      registry,
      now: () => NOW,
      terminal,
      deletionWait: FAST_DELETION_WAIT,
    })
  return { neon, registry, registryPath, run, directory }
}

it("nombra las ramas con prefijo, fecha UTC y un motivo sin acentos", () => {
  expect(buildTestBranchName("Migración de Pagos #2", NOW)).toBe(
    "agent-20261128-1530-migracion-de-pagos-2",
  )
  expect(() => buildTestBranchName("  ¡!  ", NOW)).toThrow(
    expect.objectContaining({ name: "UsageError", code: "missing_reason" }),
  )
})

it("acepta duraciones entre 10 minutos y 30 días", () => {
  expect(parseTtlMinutes("4h")).toBe(240)
  expect(parseTtlMinutes("30d")).toBe(30 * 24 * 60)
})

it.each(["5m", "31d", "4 horas", ""])("rechaza la duración «%s»", (invalid) => {
  expect(() => parseTtlMinutes(invalid)).toThrow(UsageError)
})

it("sin ramas de prueba termina bien y no lista la principal ni ramas ajenas", async () => {
  const { run } = await setup([productionBranch, userBranch])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--json"], terminal)

  expect(exitCode).toBe(0)
  expect(JSON.parse(stdout.join(""))).toEqual({
    ok: true,
    status: "clean",
    projectId: PROJECT_ID,
    leftovers: [],
    deleted: [],
    pending: [],
    forgotten: [],
  })
})

it("falla con las ramas registradas o con prefijo y da el comando para borrarlas", async () => {
  const { run } = await setup(
    [productionBranch, userBranch, registeredBranch, prefixedBranch],
    [registration(registeredBranch)],
  )
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--json"], terminal)

  expect(exitCode).toBe(1)
  const report = JSON.parse(stdout.join(""))
  expect(report.status).toBe("leftovers")
  expect(report.leftovers).toEqual([
    {
      id: "br-registrada-3",
      name: "migracion-a-mano",
      source: "registered",
      createdAt: "2026-11-28T13:00:00Z",
      ageMinutes: 150,
      expiresAt: null,
      expired: false,
      deadlineAt: "2026-11-28T17:00:00Z",
      pastDeadline: false,
      deleteCommand:
        "bun run db:branch:check --delete --branch br-registrada-3 --yes",
    },
    {
      id: "br-prefijo-4",
      name: "agent-20261128-1400-otra-maquina",
      source: "prefix",
      createdAt: "2026-11-28T14:00:00Z",
      ageMinutes: 90,
      expiresAt: "2026-11-28T15:00:00Z",
      expired: true,
      deadlineAt: null,
      pastDeadline: false,
      deleteCommand:
        "bun run db:branch:check --delete --branch br-prefijo-4 --yes",
    },
  ])
})

it("nunca cuenta ni borra la rama principal aunque esté registrada por error", async () => {
  const { run, neon } = await setup(
    [productionBranch, userBranch],
    [registration(productionBranch)],
  )
  const { terminal } = createCapturingTerminal()

  const exitCode = await run(["check", "--delete", "--yes", "--json"], terminal)

  expect(exitCode).toBe(0)
  expect(neon.deletedIds).toEqual([])
})

it("borra con --yes solo las ramas de prueba y limpia el registro", async () => {
  const { run, neon, registry } = await setup(
    [productionBranch, userBranch, registeredBranch, prefixedBranch],
    [registration(registeredBranch)],
  )
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--delete", "--yes", "--json"], terminal)

  expect(exitCode).toBe(0)
  expect(neon.deletedIds).toEqual(["br-registrada-3", "br-prefijo-4"])
  expect(neon.branches.map((branch) => branch.id)).toEqual([
    "br-produccion-1",
    "br-usuario-2",
  ])
  expect(JSON.parse(stdout.join("")).deleted).toEqual([
    { id: "br-registrada-3", name: "migracion-a-mano" },
    { id: "br-prefijo-4", name: "agent-20261128-1400-otra-maquina" },
  ])
  expect(await registry.read()).toEqual([])
})

it("rechaza borrar una rama sin registro ni prefijo", async () => {
  const { run, neon } = await setup([
    productionBranch,
    userBranch,
    prefixedBranch,
  ])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(
    ["check", "--delete", "--branch", userBranch.id, "--yes", "--json"],
    terminal,
  )

  expect(exitCode).toBe(2)
  expect(JSON.parse(stdout.join("")).error.code).toBe("branch_not_deletable")
  expect(neon.deletedIds).toEqual([])
})

it("una opción desconocida es un error de uso y no consulta Neon", async () => {
  const { run, neon } = await setup([prefixedBranch])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--borrar", "--json"], terminal)

  expect(exitCode).toBe(2)
  expect(JSON.parse(stdout.join("")).error.code).toBe("invalid_arguments")
  expect(neon.deletedIds).toEqual([])
})

it("limita el borrado a las ramas pedidas con --branch", async () => {
  const { run, neon } = await setup(
    [registeredBranch, prefixedBranch],
    [registration(registeredBranch)],
  )
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(
    ["check", "--delete", "--branch", prefixedBranch.id, "--yes", "--json"],
    terminal,
  )

  expect(exitCode).toBe(1)
  expect(neon.deletedIds).toEqual(["br-prefijo-4"])
  expect(
    JSON.parse(stdout.join("")).leftovers.map(
      (leftover: { id: string }) => leftover.id,
    ),
  ).toEqual(["br-registrada-3"])
})

it("sin terminal y sin --yes no borra y pide la confirmación explícita", async () => {
  const { run, neon } = await setup([prefixedBranch])
  const { terminal, stderr, stdout } = createCapturingTerminal({
    canPrompt: false,
  })

  const exitCode = await run(["check", "--delete"], terminal)

  expect(exitCode).toBe(2)
  expect(neon.deletedIds).toEqual([])
  expect(stdout).toEqual([])
  expect(stderr.at(-1)).toBe(
    "✗ Para borrar sin preguntar, agregá --yes: bun run db:branch:check --delete --yes",
  )
})

it("con terminal pregunta antes de borrar y respeta la respuesta", async () => {
  const declined = await setup([prefixedBranch])
  const declinedTerminal = createCapturingTerminal({
    canPrompt: true,
    answer: false,
  })
  const accepted = await setup([prefixedBranch])
  const acceptedTerminal = createCapturingTerminal({
    canPrompt: true,
    answer: true,
  })

  const declinedExit = await declined.run(
    ["check", "--delete"],
    declinedTerminal.terminal,
  )
  const acceptedExit = await accepted.run(
    ["check", "--delete"],
    acceptedTerminal.terminal,
  )

  expect(declinedExit).toBe(130)
  expect(declined.neon.deletedIds).toEqual([])
  expect(declinedTerminal.questions).toEqual([
    "¿Borrar esta rama de Neon? [s/N] ",
  ])
  expect(acceptedExit).toBe(0)
  expect(accepted.neon.deletedIds).toEqual(["br-prefijo-4"])
})

it("olvida del registro las ramas que ya no existen en Neon", async () => {
  const { run, registry } = await setup(
    [productionBranch],
    [registration(registeredBranch)],
  )
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--json"], terminal)

  expect(exitCode).toBe(0)
  expect(JSON.parse(stdout.join("")).forgotten).toEqual([
    { id: "br-registrada-3", name: "migracion-a-mano" },
  ])
  expect(await registry.read()).toEqual([])
})

it("crea la rama con vencimiento, la registra y dice cómo borrarla", async () => {
  const { run, registry } = await setup([productionBranch])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(
    ["create", "migración", "pagos", "--ttl", "2h"],
    terminal,
  )

  expect(exitCode).toBe(0)
  expect(await registry.read()).toEqual([
    {
      id: "br-nueva-9",
      name: "agent-20261128-1530-migracion-pagos",
      projectId: PROJECT_ID,
      reason: "migración pagos",
      registeredAt: "2026-11-28T15:30:00.000Z",
      deadlineAt: "2026-11-28T17:30:00.000Z",
    },
  ])
  expect(stdout.at(-1)).toBe(
    "    bun run db:branch:check --delete --branch br-nueva-9 --yes",
  )
})

it("no registra la rama principal como rama de prueba", async () => {
  const { run, registry } = await setup([productionBranch])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(
    ["register", productionBranch.id, "--json"],
    terminal,
  )

  expect(exitCode).toBe(2)
  expect(JSON.parse(stdout.join("")).error.code).toBe("protected_branch")
  expect(await registry.read()).toEqual([])
})

it("el modo plano no lleva escapes y el de color dice lo mismo", async () => {
  const plain = await setup([prefixedBranch])
  const plainTerminal = createCapturingTerminal({ colors: false })
  const colored = await setup([prefixedBranch])
  const coloredTerminal = createCapturingTerminal({ colors: true })

  await plain.run(["check"], plainTerminal.terminal)
  await colored.run(["check"], coloredTerminal.terminal)

  const plainOutput = plainTerminal.stdout.join("\n")
  expect(plainOutput).not.toMatch(ANSI_PATTERN)
  expect(coloredTerminal.stdout.join("\n")).toMatch(ANSI_PATTERN)
  expect(coloredTerminal.stdout.join("\n").replaceAll(ANSI_PATTERN, "")).toBe(
    plainOutput,
  )
  expect(plainTerminal.stdout).toEqual([
    "✗ agent-20261128-1400-otra-maquina (br-prefijo-4)\n" +
      "    creada hace 1 h 30 min · vencida · con prefijo de agente\n" +
      "    Borrala con: bun run db:branch:check --delete --branch br-prefijo-4 --yes",
    "\n✗ Queda 1 rama de prueba en Neon. Borralas al terminar de probar.",
  ])
})

it("informa la falta de configuración o una falla de Neon sin exponer la clave", async () => {
  const { registry } = await setup([])
  const missing = createCapturingTerminal()
  const unavailable = createCapturingTerminal()

  const missingExit = await runTestBranchesCommand(["check", "--json"], {
    connect: () => {
      throw new UsageError(
        "missing_configuration",
        "Completá NEON_API_KEY en .env.local.",
      )
    },
    registry,
    now: () => NOW,
    terminal: missing.terminal,
  })
  const unavailableExit = await runTestBranchesCommand(["check", "--json"], {
    connect: () => ({
      projectId: PROJECT_ID,
      api: {
        ...createInMemoryNeon([]).api,
        listBranches: async () => {
          throw new NeonApiError("GET /projects/x/branches", 503, "req-1")
        },
      },
    }),
    registry,
    now: () => NOW,
    terminal: unavailable.terminal,
  })

  expect(missingExit).toBe(2)
  expect(JSON.parse(missing.stdout.join("")).error.code).toBe(
    "missing_configuration",
  )
  expect(unavailableExit).toBe(3)
  expect(JSON.parse(unavailable.stdout.join("")).error).toEqual({
    code: "neon_api_failed",
    message:
      "Neon no respondió a GET /projects/x/branches (HTTP 503, request id req-1). Revisá NEON_API_KEY, NEON_PROJECT_ID y la conexión.",
  })
})

async function neonFixture(branchPages: NeonBranch[][]) {
  const requests: string[] = []
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`)
    if (request.headers.authorization !== `Bearer ${API_KEY}`) {
      response.writeHead(401).end()
      return
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1")
    if (
      request.method === "GET" &&
      url.pathname === `/projects/${PROJECT_ID}/branches`
    ) {
      const pageIndex = Number(url.searchParams.get("cursor") ?? "0")
      const next =
        pageIndex + 1 < branchPages.length ? String(pageIndex + 1) : undefined
      response.setHeader("Content-Type", "application/json")
      response.end(
        JSON.stringify({
          branches: branchPages[pageIndex],
          pagination: { next },
        }),
      )
      return
    }
    if (
      request.method === "DELETE" &&
      url.pathname.endsWith("/br-ya-borrada")
    ) {
      response.writeHead(404).end()
      return
    }
    response
      .writeHead(500, { "x-neon-ret-request-id": "req-falla" })
      .end(`cuerpo con ${API_KEY}`)
  })
  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolveListen)
  })
  cleanups.push(
    () =>
      new Promise<void>((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      ),
  )
  const address = server.address()
  if (!address || typeof address !== "object")
    throw new Error("neonFixture failed: the fixture server has no TCP address")
  return {
    api: createNeonBranchesApi(
      API_KEY,
      PROJECT_ID,
      `http://127.0.0.1:${String(address.port)}`,
    ),
    requests,
  }
}

it("el adaptador de Neon recorre todas las páginas y trata un 404 al borrar como rama ya borrada", async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => ({
    ...userBranch,
    id: `br-pagina-${index}`,
  }))
  const { api, requests } = await neonFixture([firstPage, [prefixedBranch]])

  const branches = await api.listBranches()
  await api.deleteBranch("br-ya-borrada")

  expect(branches.length).toBe(101)
  expect(requests).toEqual([
    `GET /projects/${PROJECT_ID}/branches?limit=100`,
    `GET /projects/${PROJECT_ID}/branches?limit=100&cursor=1`,
    `DELETE /projects/${PROJECT_ID}/branches/br-ya-borrada`,
  ])
})

it("el adaptador de Neon falla con método, ruta y request id, sin la clave ni el cuerpo", async () => {
  const { api } = await neonFixture([[]])

  const failure = await api.deleteBranch("br-otra").then(
    () => undefined,
    (error: unknown) => error,
  )

  expect(failure).toBeInstanceOf(NeonApiError)
  expect((failure as NeonApiError).message).toBe(
    `Neon no respondió a DELETE /projects/${PROJECT_ID}/branches/br-otra (HTTP 500, request id req-falla).`,
  )
  expect((failure as NeonApiError).message).not.toMatch(new RegExp(API_KEY))
})

it("el comando real muestra la ayuda y pide la configuración sin colgarse", async () => {
  const directory = await mkdtemp(join(tmpdir(), "neon-branches-cli-"))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  await writeFile(
    join(directory, ".env.local"),
    "NEON_PROJECT_ID=proyecto-ensayo\n",
  )
  const script = fileURLToPath(new URL("./cli.ts", import.meta.url))
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" }
  delete env.NEON_API_KEY
  delete env.NEON_PROJECT_ID
  const options = { cwd: directory, env }

  const help = await runCommand("bun", [script, "--help"], options)

  expect(help.stdout).toMatch(/^Ramas de prueba en Neon/)
  await expect(
    runCommand("bun", [script, "check", "--json"], options),
  ).rejects.toMatchObject({
    code: 2,
    stdout:
      JSON.stringify({
        ok: false,
        error: {
          code: "missing_configuration",
          message:
            "Completá NEON_API_KEY en .env.local. La clave se crea en Neon → Account settings → API keys.",
        },
      }) + "\n",
  })
  await expect(
    readFile(join(directory, ".data", "neon-test-branches.json")),
  ).rejects.toMatchObject({ code: "ENOENT" })
})

it("conserva en el registro las ramas de otros proyectos de Neon", async () => {
  const otherProjectBranch = registration(
    { ...registeredBranch, id: "br-otro-proyecto-7" },
    "otro-proyecto",
  )
  const { run, registry } = await setup(
    [productionBranch],
    [registration(registeredBranch), otherProjectBranch],
  )
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(["check", "--json"], terminal)

  expect(exitCode).toBe(0)
  expect(JSON.parse(stdout.join("")).forgotten).toEqual([
    { id: "br-registrada-3", name: "migracion-a-mano" },
  ])
  expect(await registry.read()).toEqual([otherProjectBranch])
})

it("no pierde registros cuando varios comandos escriben a la vez", async () => {
  const secondBranch = { ...registeredBranch, id: "br-registrada-8" }
  const { run, registry } = await setup([registeredBranch, secondBranch])

  const exitCodes = await Promise.all(
    [registeredBranch, secondBranch].map((branch) =>
      run(
        ["register", branch.id, "--json"],
        createCapturingTerminal().terminal,
      ),
    ),
  )

  expect(exitCodes).toEqual([0, 0])
  expect((await registry.read()).map((entry) => entry.id).sort()).toEqual([
    "br-registrada-3",
    "br-registrada-8",
  ])
})

it("toma el bloqueo de un proceso que terminó y espera al de uno vivo", async () => {
  const deadOwner = await setup([registeredBranch], [], {
    lockOptions: { isProcessAlive: () => false },
  })
  const liveOwner = await setup([registeredBranch], [], {
    lockOptions: { isProcessAlive: () => true, timeoutMs: 20, retryMs: 1 },
  })
  await mkdir(dirname(deadOwner.registryPath), { recursive: true })
  await mkdir(dirname(liveOwner.registryPath), { recursive: true })
  await writeFile(`${deadOwner.registryPath}.lock`, "434343")
  await writeFile(`${liveOwner.registryPath}.lock`, "424242")
  const live = createCapturingTerminal()

  const deadExit = await deadOwner.run(
    ["register", registeredBranch.id, "--json"],
    createCapturingTerminal().terminal,
  )
  const liveExit = await liveOwner.run(
    ["register", registeredBranch.id, "--json"],
    live.terminal,
  )

  expect(deadExit).toBe(0)
  expect(await deadOwner.registry.read()).toHaveLength(1)
  await expect(
    readFile(`${deadOwner.registryPath}.lock`),
  ).rejects.toMatchObject({ code: "ENOENT" })
  expect(liveExit).toBe(2)
  expect(JSON.parse(live.stdout.join("")).error.code).toBe("registry_locked")
  expect(await liveOwner.registry.read()).toEqual([])
})

it("espera a que Neon termine de borrar antes de quitar la rama del registro", async () => {
  const slow = await setup(
    [registeredBranch],
    [registration(registeredBranch)],
    {
      deletionLookups: 2,
    },
  )
  const stuck = await setup(
    [registeredBranch],
    [registration(registeredBranch)],
    {
      deletionLookups: 99,
    },
  )
  const slowTerminal = createCapturingTerminal()
  const stuckTerminal = createCapturingTerminal()

  const slowExit = await slow.run(
    ["check", "--delete", "--yes", "--json"],
    slowTerminal.terminal,
  )
  const stuckExit = await stuck.run(
    ["check", "--delete", "--yes", "--json"],
    stuckTerminal.terminal,
  )

  expect(slowExit).toBe(0)
  expect(JSON.parse(slowTerminal.stdout.join("")).deleted).toHaveLength(1)
  expect(await slow.registry.read()).toEqual([])
  expect(stuckExit).toBe(1)
  expect(JSON.parse(stuckTerminal.stdout.join(""))).toMatchObject({
    deleted: [],
    pending: [{ id: "br-registrada-3", name: "migracion-a-mano" }],
  })
  expect(await stuck.registry.read()).toEqual([registration(registeredBranch)])
})

it("borra las ramas hijas antes que sus padres", async () => {
  const parent = {
    ...prefixedBranch,
    id: "br-padre-5",
    created_at: "2026-11-28T13:00:00Z",
  }
  const child = {
    ...prefixedBranch,
    id: "br-hija-6",
    created_at: "2026-11-28T14:30:00Z",
    parent_id: parent.id,
  }
  const grandchild = {
    ...prefixedBranch,
    id: "br-nieta-7",
    created_at: "2026-11-28T14:45:00Z",
    parent_id: child.id,
  }
  const { run, neon } = await setup([parent, child, grandchild])

  const exitCode = await run(
    ["check", "--delete", "--yes", "--json"],
    createCapturingTerminal().terminal,
  )

  expect(exitCode).toBe(0)
  expect(neon.deletedIds).toEqual(["br-nieta-7", "br-hija-6", "br-padre-5"])
})

it("muestra «sin vencimiento» cuando Neon no vence la rama y el plazo local aparte", async () => {
  const { run } = await setup(
    [registeredBranch],
    [registration(registeredBranch)],
  )
  const { terminal, stdout } = createCapturingTerminal()

  await run(["check"], terminal)

  expect(stdout[0]).toContain(
    "sin vencimiento · plazo local en 1 h 30 min · registrada en este equipo",
  )
})

it("check rechaza ids sueltos antes de consultar o borrar en Neon", async () => {
  const { run, neon } = await setup([registeredBranch, prefixedBranch])
  const { terminal, stdout } = createCapturingTerminal()

  const exitCode = await run(
    ["check", registeredBranch.id, "--delete", "--yes", "--json"],
    terminal,
  )

  expect(exitCode).toBe(2)
  expect(JSON.parse(stdout.join("")).error.code).toBe("unexpected_operands")
  expect(neon.deletedIds).toEqual([])
})

/** Local Neon stand-in that answers 200 with `body` to every request. */
async function unexpectedNeon(body: unknown) {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "application/json")
    response.end(JSON.stringify(body))
  })
  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolveListen)
  })
  cleanups.push(
    () =>
      new Promise<void>((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      ),
  )
  const address = server.address()
  if (!address || typeof address !== "object")
    throw new Error("unexpectedNeon failed: the server has no TCP address")
  return createNeonBranchesApi(
    API_KEY,
    PROJECT_ID,
    `http://127.0.0.1:${String(address.port)}`,
  )
}

it.each([
  { label: "sin branches", body: {} },
  { label: "una rama sin id", body: { branches: [{ name: "x" }] } },
])(
  "falla con código 3 y no poda el registro si Neon responde $label",
  async ({ body }) => {
    const { registry } = await setup([], [registration(registeredBranch)])
    const api = await unexpectedNeon(body)
    const { terminal, stdout } = createCapturingTerminal()

    const exitCode = await runTestBranchesCommand(
      ["check", "--delete", "--yes", "--json"],
      {
        connect: () => ({ api, projectId: PROJECT_ID }),
        registry,
        now: () => NOW,
        terminal,
        deletionWait: FAST_DELETION_WAIT,
      },
    )

    expect(exitCode).toBe(3)
    expect(JSON.parse(stdout.join("")).error.code).toBe(
      "neon_unexpected_response",
    )
    expect(await registry.read()).toEqual([registration(registeredBranch)])
  },
)

it("rechaza respuestas de rama y de borrado con formato inesperado", async () => {
  const api = await unexpectedNeon({ ok: true })

  await expect(api.getBranch("br-x")).rejects.toBeInstanceOf(
    NeonUnexpectedResponseError,
  )
  await expect(api.deleteBranch("br-x")).rejects.toBeInstanceOf(
    NeonUnexpectedResponseError,
  )
})

it("dos comandos que encuentran el mismo bloqueo huérfano no entran juntos", async () => {
  const deadPid = 434_343
  const directory = await mkdtemp(join(tmpdir(), "neon-orphan-lock-"))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  const registryPath = join(directory, "neon-test-branches.json")
  await writeFile(`${registryPath}.lock`, String(deadPid))
  const registry = createFileRegistry(registryPath, {
    isProcessAlive: (pid) => pid !== deadPid,
    retryMs: 1,
  })
  let insideCount = 0
  let maximumInside = 0
  const yieldTurns = async () => {
    for (let turn = 0; turn < 50; turn++)
      await new Promise((resolveTurn) => setImmediate(resolveTurn))
  }
  const contend = (branchId: string) =>
    registry.update(async (entries) => {
      insideCount++
      maximumInside = Math.max(maximumInside, insideCount)
      await yieldTurns()
      insideCount--
      return [...entries, { ...registration(registeredBranch), id: branchId }]
    })

  const branchIds = Array.from(
    { length: 12 },
    (_, index) => `br-${String(index)}`,
  )

  await Promise.all(branchIds.map((branchId) => contend(branchId)))

  expect(maximumInside).toBe(1)
  expect((await registry.read()).map((entry) => entry.id).sort()).toEqual(
    [...branchIds].sort(),
  )
})

it("no borra un bloqueo vivo aunque otro proceso lo haya visto huérfano antes", async () => {
  const deadPid = 434_343
  const directory = await mkdtemp(join(tmpdir(), "neon-stale-view-"))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  const registryPath = join(directory, "neon-test-branches.json")
  const lockPath = `${registryPath}.lock`
  await writeFile(lockPath, String(deadPid))
  const registry = createFileRegistry(registryPath, {
    isProcessAlive: (pid) => pid !== deadPid,
  })
  const observed: { removed?: boolean; lockOwner?: string } = {}

  await registry.update(async (entries) => {
    observed.removed = await removeOrphanLock(lockPath, String(deadPid))
    observed.lockOwner = await readFile(lockPath, "utf8")
    return entries
  })

  expect(observed).toEqual({ removed: false, lockOwner: String(process.pid) })
})
