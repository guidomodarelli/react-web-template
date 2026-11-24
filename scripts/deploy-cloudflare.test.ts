// @vitest-environment node
import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, expect, it } from "vitest"
import { z } from "zod"

const workerConfig = z.object({
  name: z.string(),
  r2_buckets: z.array(
    z.object({ binding: z.string(), bucket_name: z.string() }),
  ),
})

const project = mkdtempSync(join(tmpdir(), "cloudflare-deploy-integration-"))
const configPath = join(project, "wrangler.jsonc")
const outdir = join(project, "preview")
const productionTrace = join(project, "production-trace.jsonl")
const stagingName = "integration-worker-staging"
const uploads = {
  binding: "UPLOADS",
  bucket_name: "integration-assets-staging",
}
let result: SpawnSyncReturns<string>

beforeAll(() => {
  for (const entry of [
    "package.json",
    "scripts",
    "src",
    "tsconfig.json",
    "vite.config.ts",
  ]) {
    cpSync(entry, join(project, entry), { recursive: true })
  }
  symlinkSync(
    join(process.cwd(), "node_modules"),
    join(project, "node_modules"),
    "junction",
  )
  writeFileSync(
    join(project, ".env.production"),
    `WRANGLER_OUTPUT_FILE_PATH=${productionTrace.replaceAll("\\", "/")}\n`,
  )
  writeFileSync(
    configPath,
    JSON.stringify({
      name: "integration-worker",
      main: "@tanstack/react-start/server-entry",
      compatibility_date: "2026-11-23",
      compatibility_flags: ["nodejs_compat"],
      env: { staging: { name: stagingName, r2_buckets: [uploads] } },
    }),
  )
  result = spawnSync(
    "bun",
    ["run", "deploy:staging", "--dry-run", "--outdir", outdir],
    {
      cwd: project,
      encoding: "utf8",
      env: {
        ...process.env,
        CI: "true",
        NODE_ENV: "development",
        CLOUDFLARE_ENV: "production",
        CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH: configPath,
        CLOUDFLARE_API_TOKEN: "invalid-dry-run-test-token",
        WRANGLER_SEND_METRICS: "false",
      },
      timeout: 50_000,
    },
  )
}, 60_000)

afterAll(() => {
  rmSync(project, { recursive: true, force: true })
})

it("builds the requested staging Worker and passes dry-run and outdir to Wrangler", () => {
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain("--dry-run: exiting now.")
  const compiled = workerConfig.parse(
    JSON.parse(
      readFileSync(join(project, "dist/server/wrangler.json"), "utf8"),
    ),
  )
  expect(compiled.name).toBe(stagingName)
  expect(compiled.r2_buckets).toEqual([uploads])
  expect(existsSync(productionTrace)).toBe(false)
  expect(readFileSync(join(outdir, "index.js")).byteLength).toBeGreaterThan(0)
})
