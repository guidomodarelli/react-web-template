// @vitest-environment node
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "vitest"

const script = fileURLToPath(new URL("./check-cloudflare.ts", import.meta.url))

it.each([
  {
    name: "react-web-template",
    bucket: "test-files",
    diagnostic: "Configurá el nombre del Worker",
  },
  {
    name: "test-worker",
    bucket: "replace-with-your-staging-bucket",
    diagnostic: "Configurá el bucket de UPLOADS",
  },
])(
  "rejects placeholder deployment configuration for $name",
  ({ name, bucket, diagnostic }) => {
    const directory = mkdtempSync(join(tmpdir(), "cloudflare-setup-"))
    const configPath = join(directory, "wrangler.jsonc")
    writeFileSync(
      configPath,
      JSON.stringify({
        name,
        r2_buckets: [{ binding: "UPLOADS", bucket_name: bucket }],
      }),
    )
    try {
      const result = spawnSync("bun", [script], {
        cwd: directory,
        encoding: "utf8",
        env: { ...process.env, CLOUDFLARE_ENV: "" },
      })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain(diagnostic)
      expect(result.stdout).not.toContain("Regenerar tipos")
    } finally {
      unlinkSync(configPath)
      rmdirSync(directory)
    }
  },
)
