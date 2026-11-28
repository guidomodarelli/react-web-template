import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { join, relative, resolve, sep } from "node:path"

/** Carpeta local e ignorada por Git donde el proyecto guarda datos de desarrollo y de prueba. */
export const DATA_DIRECTORY = ".data"
/** Subcarpeta de `.data` para los datos temporales de cada corrida. Se borran al terminar. */
export const TEMPORARY_DATA_DIRECTORY = "tmp"
/** Archivo que identifica al proceso dueño de un directorio temporal. */
export const OWNER_PID_FILE = ".owner-pid"
/**
 * Entradas de `.data` con datos que se conservan a propósito: los datos de desarrollo, los respaldos y el
 * registro de ramas de prueba de Neon (`bun run db:branch:*`), que no se puede regenerar.
 */
export const PERSISTENT_DATA_ENTRIES = [
  "dev",
  "backups",
  "neon-test-branches.json",
] as const
/** Entradas de `.data` que se regeneran solas en la próxima corrida, como la compilación y la caché de las pruebas. */
export const REGENERABLE_DATA_ENTRIES = ["test"] as const
/** Archivos de bloqueo cuyo PID indica que un proceso sigue usando el directorio. */
const LOCK_FILE_PATTERN = /(?:\.lock|^postmaster\.pid)$/
export const DEFAULT_STALE_HOURS = 24
/** Límite de lo no persistente en `.data`. Alcanza para una compilación de pruebas y algunos temporales. */
export const DEFAULT_DATA_LIMIT_MB = 150
export const DATA_LIMIT_ENV = "DATA_LIMIT_MB"
const BYTES_PER_KB = 1024
export const BYTES_PER_MB = BYTES_PER_KB ** 2
const MS_PER_HOUR = 3_600_000
const MINUTES_PER_HOUR = 60
const HOURS_PER_DAY = 24
/** Hasta este valor la antigüedad se muestra en horas; desde ahí, en días. */
const MAX_AGE_IN_HOURS = 48
const MAX_ECHOED_VALUE_LENGTH = 20
const SIZE_COLUMN_WIDTH = 9
const AGE_COLUMN_WIDTH = 8

export type DataEntryKind =
  "persistent" | "temporary" | "regenerable" | "unclassified"

export interface DataEntry {
  /** Ruta relativa al proyecto, con `/`. */
  path: string
  kind: DataEntryKind
  sizeBytes: number
  /** Última modificación dentro de la entrada, en milisegundos desde epoch. */
  modifiedAtMs: number
  /** Motivo por el que la entrada está en uso, o `undefined` si nadie la usa. */
  inUse: string | undefined
  discardable: boolean
  /** Por qué se borra o se conserva, para mostrarlo a una persona. */
  reason: string
}

export interface DataScan {
  dataDirectory: string
  exists: boolean
  totalBytes: number
  /** Bytes fuera de los datos persistentes: lo que cuenta para el límite. */
  managedBytes: number
  entries: DataEntry[]
}

interface ScanOptions {
  staleMs?: number
  nowMs?: number
  isProcessAlive?: (pid: number) => boolean
}

interface TreeSummary {
  sizeBytes: number
  modifiedAtMs: number
  lockFiles: string[]
}

/** Indica si existe un proceso con ese PID. `EPERM` significa que existe aunque no se le puedan mandar señales. */
export function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM"
  }
}

async function summarizeTree(path: string): Promise<TreeSummary> {
  const stats = await lstat(path)
  const summary: TreeSummary = {
    sizeBytes: stats.isDirectory() ? 0 : stats.size,
    modifiedAtMs: stats.mtimeMs,
    lockFiles: [],
  }
  if (!stats.isDirectory()) return summary
  const pending = [path]
  for (
    let directory = pending.pop();
    directory !== undefined;
    directory = pending.pop()
  ) {
    const children = await readdir(directory, { withFileTypes: true })
    for (const child of children) {
      const childPath = join(directory, child.name)
      const childStats = await lstat(childPath)
      summary.modifiedAtMs = Math.max(summary.modifiedAtMs, childStats.mtimeMs)
      if (child.isDirectory()) pending.push(childPath)
      else {
        summary.sizeBytes += childStats.size
        if (child.name === OWNER_PID_FILE || LOCK_FILE_PATTERN.test(child.name))
          summary.lockFiles.push(childPath)
      }
    }
  }
  return summary
}

async function readPid(file: string) {
  const firstLine =
    (await readFile(file, "utf8").catch(() => ""))
      .split(/\r?\n/, 1)[0]
      ?.trim() ?? ""
  const pid = Number(firstLine)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
}

function classify(name: string, insideTemporary: boolean): DataEntryKind {
  if (insideTemporary) return "temporary"
  if ((PERSISTENT_DATA_ENTRIES as readonly string[]).includes(name))
    return "persistent"
  if ((REGENERABLE_DATA_ENTRIES as readonly string[]).includes(name))
    return "regenerable"
  return "unclassified"
}

const KIND_REASONS: Record<Exclude<DataEntryKind, "persistent">, string> = {
  temporary: "temporal de una corrida",
  regenerable: "compilación y caché que se regeneran en la próxima prueba",
  unclassified: "resto manual fuera de la convención (.data/tmp)",
}

async function describeEntry(
  projectDirectory: string,
  path: string,
  kind: DataEntryKind,
  options: Required<ScanOptions>,
): Promise<DataEntry> {
  const tree = await summarizeTree(path)
  const relativePath = relative(projectDirectory, path).split(sep).join("/")
  const base = {
    path: relativePath,
    kind,
    sizeBytes: tree.sizeBytes,
    modifiedAtMs: tree.modifiedAtMs,
  }
  if (kind === "persistent") {
    return {
      ...base,
      inUse: undefined,
      discardable: false,
      reason: "datos que se conservan",
    }
  }
  let ownerDied = false
  for (const lockFile of tree.lockFiles) {
    const pid = await readPid(lockFile)
    if (pid === undefined) continue
    if (options.isProcessAlive(pid)) {
      const lockName = relative(path, lockFile).split(sep).join("/")
      return {
        ...base,
        inUse: `${lockName} pertenece al proceso ${String(pid)}, que sigue activo`,
        discardable: false,
        reason: "en uso",
      }
    }
    if (lockFile.endsWith(OWNER_PID_FILE)) ownerDied = true
  }
  if (ownerDied)
    return {
      ...base,
      inUse: undefined,
      discardable: true,
      reason: KIND_REASONS[kind] + "; su proceso ya terminó",
    }
  const ageMs = options.nowMs - tree.modifiedAtMs
  if (ageMs < options.staleMs)
    return {
      ...base,
      inUse: undefined,
      discardable: false,
      reason: "modificado recientemente",
    }
  return {
    ...base,
    inUse: undefined,
    discardable: true,
    reason: KIND_REASONS[kind],
  }
}

/**
 * Recorre `.data` y clasifica cada entrada de primer nivel (y cada corrida dentro de `.data/tmp`).
 * Lo persistente nunca es descartable; lo demás lo es si nadie lo usa y no cambió dentro de `staleMs`,
 * o si el proceso dueño de un directorio temporal ya terminó.
 */
export async function scanDataDirectory(
  projectDirectory: string,
  {
    staleMs = DEFAULT_STALE_HOURS * MS_PER_HOUR,
    nowMs = Date.now(),
    isProcessAlive: processAlive = isProcessAlive,
  }: ScanOptions = {},
): Promise<DataScan> {
  const options = { staleMs, nowMs, isProcessAlive: processAlive }
  const dataDirectory = resolve(projectDirectory, DATA_DIRECTORY)
  let names: string[]
  try {
    names = await readdir(dataDirectory)
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {
        dataDirectory,
        exists: false,
        totalBytes: 0,
        managedBytes: 0,
        entries: [],
      }
    }
    throw new Error(`No se pudo leer ${dataDirectory}.`, { cause: error })
  }
  const entries: DataEntry[] = []
  for (const name of names.sort()) {
    const path = join(dataDirectory, name)
    if (
      name === TEMPORARY_DATA_DIRECTORY &&
      (await lstat(path)).isDirectory()
    ) {
      for (const runName of (await readdir(path)).sort()) {
        entries.push(
          await describeEntry(
            projectDirectory,
            join(path, runName),
            "temporary",
            options,
          ),
        )
      }
      continue
    }
    entries.push(
      await describeEntry(
        projectDirectory,
        path,
        classify(name, false),
        options,
      ),
    )
  }
  const totalBytes = entries.reduce(
    (total, entry) => total + entry.sizeBytes,
    0,
  )
  const managedBytes = entries
    .filter((entry) => entry.kind !== "persistent")
    .reduce((total, entry) => total + entry.sizeBytes, 0)
  return { dataDirectory, exists: true, totalBytes, managedBytes, entries }
}

/** Borra solo las entradas descartables del escaneo, dentro de `.data`. Devuelve las que no pudo borrar con su error. */
export async function removeDataEntries(
  projectDirectory: string,
  entries: DataEntry[],
) {
  const dataDirectory = resolve(projectDirectory, DATA_DIRECTORY)
  const failures: Array<{ entry: DataEntry; error: unknown }> = []
  for (const entry of entries) {
    const path = resolve(projectDirectory, entry.path)
    if (!entry.discardable || !path.startsWith(dataDirectory + sep)) {
      failures.push({
        entry,
        error: new Error(`${entry.path} no es descartable.`),
      })
      continue
    }
    try {
      await rm(path, { recursive: true, force: true, maxRetries: 3 })
    } catch (error) {
      failures.push({ entry, error })
    }
  }
  return failures
}

/** Lee el límite en MB de `DATA_LIMIT_MB`. `0` desactiva el límite. */
export function readDataLimitMb(environment: NodeJS.ProcessEnv = process.env) {
  const raw = environment[DATA_LIMIT_ENV]
  if (raw === undefined || raw.trim() === "") return DEFAULT_DATA_LIMIT_MB
  const limit = Number(raw)
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new Error(
      `${DATA_LIMIT_ENV} debe ser un número entero de MB mayor o igual a 0; recibió «${raw.slice(0, MAX_ECHOED_VALUE_LENGTH)}».`,
    )
  }
  return limit
}

export type DataCheckStatus = "ok" | "stale" | "over-limit"

export interface DataCheck {
  status: DataCheckStatus
  limitBytes: number | undefined
  scan: DataScan
  discardable: DataEntry[]
  discardableBytes: number
}

/** Evalúa `.data` contra el límite: `over-limit` si lo descartable lo supera, `stale` si hay restos viejos sin uso. */
export async function checkDataDirectory(
  projectDirectory: string,
  {
    limitMb = readDataLimitMb(),
    ...options
  }: ScanOptions & { limitMb?: number } = {},
): Promise<DataCheck> {
  const scan = await scanDataDirectory(projectDirectory, options)
  const discardable = scan.entries.filter((entry) => entry.discardable)
  const discardableBytes = discardable.reduce(
    (total, entry) => total + entry.sizeBytes,
    0,
  )
  const limitBytes = limitMb === 0 ? undefined : limitMb * BYTES_PER_MB
  let status: DataCheckStatus = discardable.length > 0 ? "stale" : "ok"
  if (limitBytes !== undefined && scan.managedBytes > limitBytes)
    status = "over-limit"
  return { status, limitBytes, scan, discardable, discardableBytes }
}

/**
 * Crea `.data/tmp/<prefijo><aleatorio>` dentro del proyecto y anota el PID dueño, para que `data:clean`
 * lo borre si el proceso termina sin limpiar (por ejemplo, con un corte forzado).
 */
export async function createTemporaryDataDirectory(
  prefix: string,
  projectDirectory = process.cwd(),
) {
  const temporaryRoot = resolve(
    projectDirectory,
    DATA_DIRECTORY,
    TEMPORARY_DATA_DIRECTORY,
  )
  await mkdir(temporaryRoot, { recursive: true })
  const directory = await mkdtemp(join(temporaryRoot, prefix))
  await writeFile(join(directory, OWNER_PID_FILE), String(process.pid))
  return directory
}

export function formatBytes(bytes: number) {
  if (bytes < BYTES_PER_KB) return `${String(bytes)} B`
  if (bytes < BYTES_PER_MB) return `${(bytes / BYTES_PER_KB).toFixed(1)} KB`
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`
}

export function formatAge(ageMs: number) {
  const hours = Math.max(0, ageMs) / MS_PER_HOUR
  if (hours < 1) return `${String(Math.round(hours * MINUTES_PER_HOUR))} min`
  if (hours < MAX_AGE_IN_HOURS) return `${String(Math.round(hours))} h`
  return `${String(Math.round(hours / HOURS_PER_DAY))} días`
}

/** Una fila alineada de tamaño, antigüedad (si se pasa) y ruta, con el motivo al final. */
export function formatEntryRow(
  entry: DataEntry,
  { nowMs, note }: { nowMs?: number; note: string },
) {
  const size = formatBytes(entry.sizeBytes).padStart(SIZE_COLUMN_WIDTH)
  const age =
    nowMs === undefined
      ? ""
      : `  ${formatAge(nowMs - entry.modifiedAtMs).padStart(AGE_COLUMN_WIDTH)}`
  return `  ${size}${age}  ${entry.path}  ${note}`
}

/** Antigüedad en horas con un decimal, para la salida JSON. */
export function ageInHours(entry: DataEntry, nowMs: number) {
  return Number(((nowMs - entry.modifiedAtMs) / MS_PER_HOUR).toFixed(1))
}

export function hoursToMs(hours: number) {
  return hours * MS_PER_HOUR
}
