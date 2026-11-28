// @vitest-environment node
import { execFile } from "node:child_process"
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { afterEach, describe, expect, it } from "vitest"
import {
  checkDataDirectory,
  createTemporaryDataDirectory,
  DATA_OWNERS_DIRECTORY,
  OWNER_PID_FILE,
  readDataLimitMb,
  registerDataOwner,
  removeDataEntries,
  type DataFileSystem,
  scanDataDirectory,
} from "./data-storage"

const run = promisify(execFile)
const DAY_MS = 86_400_000
const LIVE_PID = 424_242
const DEAD_PID = 434_343
const onlyLivePid = (pid: number) => pid === LIVE_PID
const cleanScript = fileURLToPath(new URL("./data-clean.ts", import.meta.url))
const createdProjects: string[] = []

afterEach(async () => {
  await Promise.all(
    createdProjects
      .splice(0)
      .map((project) => rm(project, { recursive: true, force: true })),
  )
})

async function createEmptyProject(prefix: string) {
  const project = await mkdtemp(join(tmpdir(), prefix))
  createdProjects.push(project)
  return project
}

async function writeTree(path: string, files: Record<string, string>) {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(join(path, name, ".."), { recursive: true })
    await writeFile(join(path, name), content)
  }
}

/** Fecha cada archivo y carpeta del árbol, de las hojas hacia arriba, para simular una entrada vieja. */
async function setTreeTime(path: string, time: Date) {
  if ((await stat(path)).isDirectory()) {
    for (const child of await readdir(path))
      await setTreeTime(join(path, child), time)
  }
  await utimes(path, time, time)
}

async function createProject(livePid = LIVE_PID, prefix = "data-storage-") {
  const project = await createEmptyProject(prefix)
  const data = join(project, ".data")
  const old = new Date(Date.now() - 3 * DAY_MS)
  await writeTree(join(data, "dev"), {
    "postgres/base/1": "x".repeat(2048),
    "postgres.lock": String(DEAD_PID),
  })
  await writeTree(data, { "neon-test-branches.json": "{}" })
  await writeTree(join(data, "perf"), {
    "build-after1/index.js": "x".repeat(4096),
  })
  await writeTree(join(data, "test"), {
    "build/server/index.js": "x".repeat(1024),
  })
  await writeTree(join(data, "tmp", "runtime-old"), { "package.json": "{}" })
  await writeTree(join(data, "tmp", "hmr-recent"), { "package.json": "{}" })
  await writeTree(join(data, "tmp", "watch-orphan"), {
    [OWNER_PID_FILE]: String(DEAD_PID),
    "a/index.js": "x",
  })
  await writeTree(join(data, "tmp", "watch-active"), {
    [OWNER_PID_FILE]: String(livePid),
    "a/index.js": "x",
  })
  await writeTree(join(data, "manual-server"), {
    "dev/postgres.lock": String(livePid),
  })
  for (const name of [
    "dev",
    "neon-test-branches.json",
    "perf",
    "test",
    "manual-server",
  ])
    await setTreeTime(join(data, name), old)
  for (const name of ["runtime-old", "watch-active"])
    await setTreeTime(join(data, "tmp", name), old)
  return project
}

const expectedDiscardable = [
  ".data/perf",
  ".data/test",
  ".data/tmp/runtime-old",
  ".data/tmp/watch-orphan",
]

describe("scanDataDirectory", () => {
  it("keeps persistent, recent and in-use entries", async () => {
    const project = await createProject()

    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
    })

    const byPath = new Map(scan.entries.map((entry) => [entry.path, entry]))
    expect(
      scan.entries
        .filter((entry) => entry.discardable)
        .map((entry) => entry.path),
    ).toEqual(expectedDiscardable)
    expect(byPath.get(".data/dev")?.kind).toBe("persistent")
    expect(byPath.get(".data/neon-test-branches.json")?.kind).toBe("persistent")
    expect(byPath.get(".data/tmp/hmr-recent")?.reason).toBe(
      "modificado recientemente",
    )
    expect(byPath.get(".data/tmp/watch-orphan")?.reason).toMatch(
      /su proceso ya terminó/,
    )
    expect(byPath.get(".data/tmp/watch-active")?.inUse).toMatch(/424242/)
    expect(byPath.get(".data/manual-server")?.inUse).toMatch(
      /dev\/postgres\.lock/,
    )
  })

  it("counts only non-persistent entries toward the limit", async () => {
    const project = await createProject()

    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
    })

    const persistentBytes = scan.entries
      .filter((entry) => entry.kind === "persistent")
      .reduce((total, entry) => total + entry.sizeBytes, 0)
    expect(scan.managedBytes).toBe(scan.totalBytes - persistentBytes)
  })
})

describe("loose lock files in .data", () => {
  it("treats a lock file at the root of .data as its own lock", async () => {
    const project = await createEmptyProject("data-loose-lock-")
    const data = join(project, ".data")
    const old = new Date(Date.now() - 3 * DAY_MS)
    await writeTree(data, {
      "neon-test-branches.json.lock": String(LIVE_PID),
      "abandoned.lock": String(DEAD_PID),
    })
    for (const name of ["neon-test-branches.json.lock", "abandoned.lock"])
      await setTreeTime(join(data, name), old)

    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
    })

    const byPath = new Map(scan.entries.map((entry) => [entry.path, entry]))
    expect(byPath.get(".data/neon-test-branches.json.lock")).toMatchObject({
      discardable: false,
      inUse:
        "neon-test-branches.json.lock pertenece al proceso 424242, que sigue activo",
    })
    expect(byPath.get(".data/abandoned.lock")?.discardable).toBe(true)
  })
})

describe("removeDataEntries", () => {
  it("removes only discardable entries and refuses persistent ones", async () => {
    const project = await createProject()
    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
    })
    const discardable = scan.entries.filter((entry) => entry.discardable)
    const persistent = scan.entries.filter(
      (entry) => entry.kind === "persistent",
    )

    const { failures } = await removeDataEntries(
      project,
      [...discardable, ...persistent],
      { isProcessAlive: onlyLivePid },
    )

    expect(failures.map((failure) => failure.entry.path)).toEqual([
      ".data/dev",
      ".data/neon-test-branches.json",
    ])
    expect((await readdir(join(project, ".data"))).sort()).toEqual([
      "dev",
      "manual-server",
      "neon-test-branches.json",
      "tmp",
    ])
    expect((await readdir(join(project, ".data", "tmp"))).sort()).toEqual([
      "hmr-recent",
      "watch-active",
    ])
  })

  it("skips entries that became in use or changed after the scan", async () => {
    const project = await createProject()
    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
    })
    const discardable = scan.entries.filter((entry) => entry.discardable)
    await writeFile(
      join(project, ".data", "tmp", "watch-orphan", OWNER_PID_FILE),
      String(LIVE_PID),
    )
    await writeFile(join(project, ".data", "perf", "new-build.js"), "x")

    const removal = await removeDataEntries(project, discardable, {
      isProcessAlive: onlyLivePid,
    })

    expect(removal.removed.map((entry) => entry.path)).toEqual([
      ".data/test",
      ".data/tmp/runtime-old",
    ])
    expect(removal.skipped).toEqual([
      {
        entry: expect.objectContaining({ path: ".data/perf" }),
        reason: "modificado recientemente",
      },
      {
        entry: expect.objectContaining({ path: ".data/tmp/watch-orphan" }),
        reason: expect.stringMatching(/424242, que sigue activo/),
      },
    ])
    expect((await stat(join(project, ".data", "perf"))).isDirectory()).toBe(
      true,
    )
  })
})

describe("registerDataOwner", () => {
  it("keeps an entry used by a live process regardless of its age", async () => {
    const project = await createProject()
    const releaseOwner = await registerDataOwner(
      [join(project, ".data", "test", "build"), join(project, "outside")],
      project,
    )

    // The marker just written can carry an mtime slightly ahead of Date.now() on some filesystems.
    const whileOwned = await scanDataDirectory(project, {
      staleMs: 0,
      nowMs: Date.now() + DAY_MS,
    })
    releaseOwner()
    const afterRelease = await scanDataDirectory(project, {
      staleMs: 0,
      nowMs: Date.now() + DAY_MS,
    })

    const testEntry = (scan: typeof whileOwned) =>
      scan.entries.find((entry) => entry.path === ".data/test")
    expect(testEntry(whileOwned)).toMatchObject({
      discardable: false,
      inUse: expect.stringContaining(
        `${DATA_OWNERS_DIRECTORY}/${String(process.pid)}.lock`,
      ),
    })
    expect(testEntry(afterRelease)?.discardable).toBe(true)
  })
})

/** Wraps a filesystem read so it fails with `code` for the paths that `matches` selects. */
function failWith<Result>(
  code: string,
  matches: (path: string) => boolean,
  operation: (path: string) => Promise<Result>,
) {
  return (path: string) =>
    matches(path)
      ? Promise.reject(Object.assign(new Error(`${code}: ${path}`), { code }))
      : operation(path)
}

const readEntries = (path: string) => readdir(path, { withFileTypes: true })

describe("scan with vanishing entries", () => {
  it("skips entries removed by another process during the scan", async () => {
    const project = await createProject()
    const fileSystem: DataFileSystem = {
      lstat: failWith(
        "ENOENT",
        (path) => path.endsWith("perf"),
        (path) => lstat(path),
      ),
      readdir: failWith(
        "ENOTDIR",
        (path) => path.endsWith("test"),
        readEntries,
      ),
    }

    const scan = await scanDataDirectory(project, {
      isProcessAlive: onlyLivePid,
      fileSystem,
    })

    const paths = scan.entries.map((entry) => entry.path)
    expect(paths).not.toContain(".data/perf")
    expect(paths).toContain(".data/test")
  })

  it("propagates any other filesystem error", async () => {
    const project = await createProject()
    const fileSystem: DataFileSystem = {
      lstat: failWith(
        "EACCES",
        (path) => path.endsWith("perf"),
        (path) => lstat(path),
      ),
      readdir: readEntries,
    }

    await expect(
      scanDataDirectory(project, { fileSystem }),
    ).rejects.toMatchObject({ code: "EACCES" })
  })
})

describe("checkDataDirectory", () => {
  it("reports over-limit, stale and disabled limits", async () => {
    const project = await createProject()

    const overLimit = await checkDataDirectory(project, {
      limitMb: 0.001,
      isProcessAlive: onlyLivePid,
    })
    const withoutLimit = await checkDataDirectory(project, {
      limitMb: 0,
      isProcessAlive: onlyLivePid,
    })
    const generous = await checkDataDirectory(project, {
      limitMb: 1,
      isProcessAlive: onlyLivePid,
    })

    expect(overLimit.status).toBe("over-limit")
    expect(withoutLimit.status).toBe("stale")
    expect(withoutLimit.limitBytes).toBeUndefined()
    expect(generous.status).toBe("stale")
    expect(generous.discardable).toHaveLength(4)
  })

  it("reports ok when .data does not exist", async () => {
    const project = await createEmptyProject("data-empty-")

    const result = await checkDataDirectory(project, { limitMb: 1 })

    expect(result.status).toBe("ok")
    expect(result.scan.exists).toBe(false)
  })
})

describe("readDataLimitMb", () => {
  it("reads DATA_LIMIT_MB and rejects invalid values", () => {
    expect(readDataLimitMb({})).toBe(150)
    expect(readDataLimitMb({ DATA_LIMIT_MB: "0" })).toBe(0)
    expect(readDataLimitMb({ DATA_LIMIT_MB: "300" })).toBe(300)
    expect(() => readDataLimitMb({ DATA_LIMIT_MB: "mucho" })).toThrow(
      /DATA_LIMIT_MB/,
    )
    expect(() => readDataLimitMb({ DATA_LIMIT_MB: "-1" })).toThrow(
      /DATA_LIMIT_MB/,
    )
  })
})

describe("createTemporaryDataDirectory", () => {
  it("creates the run directory under .data/tmp with its owner PID", async () => {
    const project = await createEmptyProject("data-temporary-")

    const directory = await createTemporaryDataDirectory("run-", project)
    const scan = await scanDataDirectory(project, { staleMs: 0 })

    expect(resolve(directory, "..")).toBe(join(project, ".data", "tmp"))
    expect(scan.entries).toHaveLength(1)
    expect(scan.entries[0]?.inUse).toMatch(new RegExp(String(process.pid)))
  })
})

const cliEnvironment = {
  ...process.env,
  NO_COLOR: "1",
  AGENT: "1",
  DATA_LIMIT_MB: "",
}

describe("data:clean", () => {
  it("reports with --json without deleting, and --yes deletes discardable entries", async () => {
    // The space forces quoting, so the suggested command reads the same on every platform.
    const project = await createProject(process.pid, "data storage-")

    const preview = await run(
      "bun",
      [cleanScript, "--project", project, "--json", "--older-than", "48"],
      { env: cliEnvironment },
    )
    const report = JSON.parse(preview.stdout) as {
      ok: boolean
      mode: string
      discardable: Array<{ path: string }>
      command: string
    }
    const removal = await run(
      "bun",
      [cleanScript, "--project", project, "--json", "--yes"],
      { env: cliEnvironment },
    )
    const removed = JSON.parse(removal.stdout) as {
      mode: string
      removed: string[]
    }

    expect(report).toMatchObject({
      ok: true,
      mode: "dry-run",
      command: `bun run data:clean -- --project '${project}' --older-than 48 --yes`,
    })
    expect(report.discardable.map((entry) => entry.path)).toEqual(
      expectedDiscardable,
    )
    expect(removed.mode).toBe("remove")
    expect(removed.removed).toContain(".data/perf")
    await expect(stat(join(project, ".data", "perf"))).rejects.toMatchObject({
      code: "ENOENT",
    })
    expect((await stat(join(project, ".data", "dev"))).isDirectory()).toBe(true)
  })

  it("lists in plain text without a terminal and deletes nothing", async () => {
    const project = await createProject(process.pid, "data storage-")
    const otherDirectory = await createEmptyProject("data-other-cwd-")

    const { stdout } = await run("bun", [cleanScript, "--project", project], {
      cwd: otherDirectory,
      env: cliEnvironment,
    })

    expect(stdout).not.toMatch(/\u001b\[/)
    expect(stdout).toMatch(/Para borrar \(4,/)
    expect(stdout).toMatch(/\.data\/perf/)
    expect(stdout).toContain(
      `Para borrarlo, corré bun run data:clean -- --project '${project}' --yes.`,
    )
    expect((await stat(join(project, ".data", "perf"))).isDirectory()).toBe(
      true,
    )
  })

  it("rejects an invalid option with exit code 2", async () => {
    const failure = run("bun", [cleanScript, "--older-than", "ayer"], {
      env: cliEnvironment,
    })

    await expect(failure).rejects.toMatchObject({
      code: 2,
      stderr: expect.stringContaining("--older-than"),
    })
  })
})
