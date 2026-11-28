import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { z } from "zod"
import { isProcessAlive } from "../data-storage"
import { UsageError, type RegisteredBranch } from "./branch-rules"

const registrySchema = z.object({
  version: z.literal(1),
  branches: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      projectId: z.string().min(1),
      reason: z.string(),
      registeredAt: z.string(),
      deadlineAt: z.string(),
    }),
  ),
})

/** Waits up to this long for another process to release the registry lock. */
const DEFAULT_LOCK_TIMEOUT_MS = 10_000
const DEFAULT_LOCK_RETRY_MS = 50

/** Storage port for the local registry, so the command can run against a temporary file in tests. */
export interface BranchRegistry {
  read(): Promise<RegisteredBranch[]>
  /**
   * Reads, transforms and writes the registry under an inter-process lock, so `create`, `register` and `check`
   * running at the same time never lose each other's entries.
   */
  update(
    change: (
      branches: RegisteredBranch[],
    ) => readonly RegisteredBranch[] | Promise<readonly RegisteredBranch[]>,
  ): Promise<void>
}

export interface RegistryLockOptions {
  timeoutMs?: number
  retryMs?: number
  isProcessAlive?: (pid: number) => boolean
}

function errorCode(error: unknown) {
  return error instanceof Error && "code" in error ? error.code : undefined
}

async function readLockOwner(lockPath: string) {
  const content = await readFile(lockPath, "utf8").catch(() => "")
  const pid = Number(content.trim())
  return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
}

/** Tries to create the lock file with this PID. Returns false when another process holds it. */
async function tryAcquireLock(lockPath: string) {
  try {
    const handle = await open(lockPath, "wx")
    try {
      await handle.writeFile(String(process.pid))
    } finally {
      await handle.close()
    }
    return true
  } catch (error) {
    if (errorCode(error) === "EEXIST") return false
    throw new UsageError(
      "registry_unwritable",
      `No se pudo crear el bloqueo del registro en ${lockPath}.`,
      { cause: error },
    )
  }
}

/**
 * Runs `task` holding `<registry>.lock`, a file with the owner's PID. A lock whose owner is no longer running is
 * taken over; a live one is waited for until `timeoutMs`. The lock is always released in `finally`.
 */
async function withRegistryLock<Result>(
  lockPath: string,
  task: () => Promise<Result>,
  {
    timeoutMs = DEFAULT_LOCK_TIMEOUT_MS,
    retryMs = DEFAULT_LOCK_RETRY_MS,
    isProcessAlive: processAlive = isProcessAlive,
  }: RegistryLockOptions,
) {
  await mkdir(dirname(lockPath), { recursive: true })
  const deadline = Date.now() + timeoutMs
  while (!(await tryAcquireLock(lockPath))) {
    const owner = await readLockOwner(lockPath)
    if (owner !== undefined && !processAlive(owner)) {
      await rm(lockPath, { force: true })
      continue
    }
    if (Date.now() >= deadline) {
      const ownerText = owner === undefined ? "" : ` (${String(owner)})`
      throw new UsageError(
        "registry_locked",
        `Otro proceso${ownerText} está usando el registro de ramas de prueba. Esperá a que termine y volvé a intentar.`,
      )
    }
    await delay(retryMs)
  }
  try {
    return await task()
  } finally {
    await rm(lockPath, { force: true })
  }
}

async function readRegistry(path: string) {
  let content: string
  try {
    content = await readFile(path, "utf8")
  } catch (error) {
    if (errorCode(error) === "ENOENT") return []
    throw new UsageError(
      "registry_unreadable",
      `No se pudo leer el registro de ramas de prueba en ${path}.`,
      { cause: error },
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    throw new UsageError(
      "registry_invalid",
      `El registro ${path} no es JSON válido. Revisalo o borralo si ya no hay ramas de prueba.`,
      { cause: error },
    )
  }
  const result = registrySchema.safeParse(parsed)
  if (!result.success) {
    throw new UsageError(
      "registry_invalid",
      `El registro ${path} no tiene el formato esperado. Revisalo o borralo si ya no hay ramas de prueba.`,
      { cause: result.error },
    )
  }
  return result.data.branches
}

async function writeRegistry(
  path: string,
  branches: readonly RegisteredBranch[],
) {
  const temporaryPath = `${path}.${String(process.pid)}.tmp`
  await writeFile(
    temporaryPath,
    JSON.stringify({ version: 1, branches }, null, 2) + "\n",
  )
  await rename(temporaryPath, path)
}

/** Registry stored as JSON in a git-ignored file of the checkout. A missing file is an empty registry. */
export function createFileRegistry(
  path: string,
  lockOptions: RegistryLockOptions = {},
): BranchRegistry {
  const lockPath = `${path}.lock`
  return {
    read: () => readRegistry(path),
    update: (change) =>
      withRegistryLock(
        lockPath,
        async () => writeRegistry(path, await change(await readRegistry(path))),
        lockOptions,
      ),
  }
}
