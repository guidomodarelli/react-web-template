import { parseArgs } from "node:util"
import { color } from "./terminal"
import {
  describeProblem,
  findingFrequencies,
  HarnessError,
  readRegistry,
  registryFormatProblem,
} from "./review-findings"

// Compara cuántas veces apareció cada tipo de error en revisiones antes y después de convertirlo en verificación.
const PROMOTED_HEADER = "Promovido"
const BEFORE_HEADER = "Antes"
const AFTER_HEADER = "Después"
/** Ancho de un instante UTC sin fracciones, `2026-11-28T16:03:06Z`. */
const INSTANT_WIDTH = "2026-11-28T16:03:06Z".length

const { values } = parseArgs({
  options: { json: { type: "boolean", default: false } },
})
/** Por qué no se pudo leer el registro, para informarlo en lugar de la tabla. */
let registryError: string | undefined
const registry: unknown = await readRegistry().catch((error: unknown) => {
  if (!(error instanceof HarnessError)) throw error
  registryError = error.message
  return undefined
})
// El registro se valida antes de elegir el formato: un registro que no se lee o no cumple el esquema falla también con
// --json, en lugar de devolver una lista vacía.
const formatProblem =
  registryError === undefined ? registryFormatProblem(registry) : undefined
const failure =
  registryError ?? (formatProblem && describeProblem(formatProblem))
const frequencies = findingFrequencies(registry)

if (failure) {
  console.error(color(failure, "error"))
  process.exitCode = 1
} else if (values.json) {
  console.log(JSON.stringify(frequencies, null, 2))
} else {
  const idWidth = Math.max(...frequencies.map(({ id }) => id.length))
  console.log(
    color(
      "Hallazgos de revisión: ocurrencias antes y después de su promoción",
      "heading",
    ),
  )
  console.log(
    `${"Tipo".padEnd(idWidth)}  ${PROMOTED_HEADER.padEnd(INSTANT_WIDTH)}  ${BEFORE_HEADER}  ${AFTER_HEADER}`,
  )
  for (const { id, promotedAt, before, after } of frequencies) {
    const row = `${id.padEnd(idWidth)}  ${(promotedAt ?? "pendiente").padEnd(INSTANT_WIDTH)}  ${String(before).padStart(BEFORE_HEADER.length)}  ${String(after).padStart(AFTER_HEADER.length)}`
    console.log(after > 0 ? color(row, "error") : row)
  }
  const totalBefore = frequencies.reduce(
    (total, { before }) => total + before,
    0,
  )
  const totalAfter = frequencies.reduce((total, { after }) => total + after, 0)
  console.log(
    color(
      `✓ ${totalBefore} ocurrencia(s) antes de promover y ${totalAfter} después.`,
      totalAfter ? "error" : "success",
    ),
  )
}
