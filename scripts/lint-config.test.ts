// @vitest-environment node
import { spawnSync } from "node:child_process"
import { rm, writeFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { expect, it } from "vitest"
import { createTemporaryDataDirectory } from "./data-storage"
import { HARNESS_LINT_CONFIG } from "./review-findings"

const projectRoot = process.cwd()
/** Una muestra que viola una regla de los dos configs: un bucle dentro del cuerpo de una prueba. */
const violatingSample =
  'import { expect, it } from "vitest"\nit("suma", () => {\n  for (const value of [1]) expect(value).toBe(1)\n})\n'

// Los tests y check:review-findings dejan muestras con errores en .data/tmp mientras corren, a la vez que el lint
// del repositorio (check:pre-push) y el escaneo de check:review-findings: si alguno las recorre, falla por archivos
// que no son del código.
/** Lintea una muestra con errores dentro de .data/tmp y devuelve si el lint la dejó afuera. */
async function lintDataSample(config: string[]) {
  const directory = await createTemporaryDataDirectory("lint-ignores-")
  try {
    await writeFile(join(directory, "sample.test.ts"), violatingSample)
    const result = spawnSync(
      "bun",
      ["lint", ...config, "-f", "json", relative(projectRoot, directory)],
      { cwd: projectRoot, encoding: "utf8", windowsHide: true },
    )
    return {
      status: result.status,
      ignored: result.stderr.includes("are ignored"),
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Mensaje de la aserción para quien tenga que corregirla. */
const ignoreFailure = (scan: string, file: string) =>
  `ERROR: ${scan} recorrió una muestra de .data/tmp. POR QUÉ: las muestras temporales tienen errores a ` +
  "propósito y este lint corre a la vez que las pruebas que las crean. CÓMO: dejá " +
  `".data/**" en los ignores globales de ${file}.`

it("el lint del repositorio ignora las muestras temporales de .data", async () => {
  expect(
    await lintDataSample([]),
    ignoreFailure("el lint del repositorio", "eslint.config.js"),
  ).toEqual({ status: 2, ignored: true })
})

it("el escaneo de check:review-findings ignora las muestras temporales de .data", async () => {
  expect(
    await lintDataSample(["--no-config-lookup", "-c", HARNESS_LINT_CONFIG]),
    ignoreFailure(
      "el escaneo de check:review-findings",
      "scripts/lint/harness.eslint.config.js",
    ),
  ).toEqual({ status: 2, ignored: true })
})
