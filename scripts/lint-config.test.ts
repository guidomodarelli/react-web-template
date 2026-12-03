// @vitest-environment node
import { spawnSync } from "node:child_process"
import { rm, writeFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { expect, it } from "vitest"
import { createTemporaryDataDirectory } from "./data-storage"

const projectRoot = process.cwd()

it("el lint del repositorio ignora las muestras temporales de .data", async () => {
  // Los tests y check:review-findings dejan muestras con errores en .data/tmp mientras corren, a la vez que el
  // lint del repositorio en check:pre-push: si el lint las recorre, falla por archivos que no son del código.
  const directory = await createTemporaryDataDirectory("lint-ignores-")
  try {
    await writeFile(
      join(directory, "sample.ts"),
      'export const sample = require("x")\n',
    )
    const result = spawnSync(
      "bun",
      ["lint", "-f", "json", relative(projectRoot, directory)],
      { cwd: projectRoot, encoding: "utf8", windowsHide: true },
    )

    expect(
      {
        status: result.status,
        ignored: result.stderr.includes("are ignored"),
      },
      "ERROR: bun lint recorrió una muestra de .data/tmp. POR QUÉ: las muestras temporales tienen errores a " +
        "propósito y el lint de check:pre-push corre a la vez que las pruebas que las crean. CÓMO: dejá " +
        '".data/**" en los ignores globales de eslint.config.js.',
    ).toEqual({ status: 2, ignored: true })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
