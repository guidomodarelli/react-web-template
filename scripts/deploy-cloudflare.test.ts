// @vitest-environment node
import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import {
  cpSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, expect, it } from "vitest"
import { createTemporaryDataDirectory } from "./data-storage"

const project = await createTemporaryDataDirectory("cloudflare-deploy-")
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
    "components.json",
    "scripts",
    "src",
    "tsconfig.json",
    "next.config.ts",
    "postcss.config.mjs",
    "open-next.config.ts",
  ]) {
    cpSync(entry, join(project, entry), { recursive: true })
  }
  writeFileSync(
    join(project, ".env.production"),
    `WRANGLER_OUTPUT_FILE_PATH=${productionTrace.replaceAll("\\", "/")}\n`,
  )
  writeFileSync(
    configPath,
    JSON.stringify({
      name: "integration-worker",
      main: ".open-next/worker.js",
      assets: { directory: ".open-next/assets", binding: "ASSETS" },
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
  expect(result.status, result.stdout + result.stderr).toBe(0)
  expect(result.stdout).toContain("--dry-run: exiting now.")
  expect(result.stdout).toContain(uploads.bucket_name)
  expect(result.stdout).toContain(stagingName)
  expect(existsSync(productionTrace)).toBe(false)
  expect(readFileSync(join(outdir, "worker.js")).byteLength).toBeGreaterThan(0)
})
