import { readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { unstable_readConfig } from "wrangler"
import { z } from "zod"
import { createTemporaryDataDirectory } from "../../data-storage"
import { FRAMEWORKS } from "../contract"
import { createProject } from "../generate"

let outputDir: string
beforeEach(async () => {
  outputDir = await createTemporaryDataDirectory("deployment-")
})
afterEach(async () => {
  await rm(outputDir, { recursive: true })
})

describe.each(FRAMEWORKS)("destinos de %s", (framework) => {
  const name = "sitio-de-prueba"

  it("Wrangler resuelve el Worker sin reservar un bucket por defecto", async () => {
    const directory = await createProject({
      name,
      framework,
      target: "cloudflare",
      features: [],
      outputDir,
    })
    const config = unstable_readConfig({
      config: join(directory, "wrangler.jsonc"),
    })
    expect(config.name).toBe(name)
    expect(config.r2_buckets).toEqual([])
  })

  it("Wrangler vincula el almacenamiento al bucket de la aplicación", async () => {
    const directory = await createProject({
      name,
      framework,
      target: "cloudflare",
      features: ["r2"],
      outputDir,
    })
    const config = unstable_readConfig({
      config: join(directory, "wrangler.jsonc"),
    })
    expect(config.r2_buckets).toEqual([
      { binding: "UPLOADS", bucket_name: "sitio-de-prueba-uploads" },
    ])
  })

  it("Vercel identifica el framework de la aplicación", async () => {
    const directory = await createProject({
      name,
      framework,
      target: "vercel",
      features: [],
      outputDir,
    })
    const config = z
      .object({ framework: z.string() })
      .parse(JSON.parse(await readFile(join(directory, "vercel.json"), "utf8")))
    expect(config.framework).toBe(
      { tanstack: "tanstack-start", next: "nextjs" }[framework],
    )
  })
})
