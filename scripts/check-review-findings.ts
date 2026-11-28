import { relative } from "node:path"
import {
  HARNESS_RULE_SAMPLES,
  REVIEW_FINDING_RULES,
  REVIEW_FINDINGS_PLUGIN,
} from "./lint/harness-rules.js"
import { color, showProgress } from "./terminal"
import {
  DEFAULT_BASE_REF,
  describeProblem,
  findPromotionRewrites,
  findRegistryProblems,
  findingFrequencies,
  HarnessError,
  findSampleProblems,
  lintWithHarness,
  pendingFindings,
  readBaseRegistry,
  readRegistry,
  REVIEW_FINDINGS_REGISTRY,
  StaleSuppressionsError,
} from "./review-findings"

const root = process.cwd()
const reviewRules = REVIEW_FINDING_RULES.map(
  ({ id }) => `${REVIEW_FINDINGS_PLUGIN}/${id}`,
)
/** Por qué no se pudo leer el registro; el primer paso lo informa como su problema. */
let registryError: string | undefined
const raw: unknown = await readRegistry().catch((error: unknown) => {
  if (!(error instanceof HarnessError)) throw error
  registryError = error.message
  return undefined
})
/** El registro de la rama base, para comprobar que ninguna fecha de promoción se movió; `undefined` sin Git o sin esa rama. */
const baseRef = process.env.REVIEW_FINDINGS_BASE_REF ?? DEFAULT_BASE_REF
const baseRegistry = await readBaseRegistry(baseRef)

/** Busca los errores promovidos en todo el repositorio; los casos anteriores ya registrados no cuentan. */
async function findPromotedErrors() {
  try {
    const report = await lintWithHarness(root, ["."])
    return report.flatMap(({ filePath, messages }) =>
      messages.map(
        ({ line, message }) => `${relative(root, filePath)}:${line} ${message}`,
      ),
    )
  } catch (error) {
    if (error instanceof StaleSuppressionsError) return [error.message]
    throw error
  }
}

const steps: { label: string; check: () => Promise<string[]> }[] = [
  {
    label: "Revisar que cada hallazgo apunte a una verificación",
    check: async () =>
      registryError
        ? [registryError]
        : [
            ...(await findRegistryProblems(raw, { root, reviewRules })),
            ...findPromotionRewrites(raw, baseRegistry),
          ].map(describeProblem),
  },
  {
    label: "Probar que cada regla falla sin el arreglo",
    check: async () =>
      (await findSampleProblems(HARNESS_RULE_SAMPLES)).map(describeProblem),
  },
  {
    label: "Buscar los errores promovidos en el código",
    check: findPromotedErrors,
  },
]

console.log(color("Hallazgos de revisión promovidos", "heading"))
let failures = 0
for (const [index, { label, check }] of steps.entries()) {
  const step = `[${index + 1}/${steps.length}] ${label}`
  const stopProgress = showProgress(step)
  process.once("SIGINT", stopProgress)
  let problems: string[]
  try {
    problems = await check()
  } catch (error) {
    // Una falla del propio control se informa como un problema más, con su qué, por qué y cómo.
    if (!(error instanceof HarnessError)) throw error
    problems = [error.message]
  } finally {
    process.off("SIGINT", stopProgress)
    stopProgress()
  }
  console.log(
    problems.length
      ? color(`✗ ${step}`, "error")
      : color(`✓ ${step}`, "success"),
  )
  for (const problem of problems) console.error("  " + problem)
  failures += problems.length
}

for (const { id, pending } of pendingFindings(raw)) {
  console.log(
    color(`! [${id}] Sin verificación todavía: ${pending}`, "heading"),
  )
}
for (const { id, uncovered } of findingFrequencies(raw).filter(
  (frequency) => frequency.uncovered > 0,
)) {
  console.log(
    color(
      `! [${id}] Volvió a aparecer en ${uncovered} revisión(es) después de su última ampliación: ampliá su verificación y anotala en extendedAt.`,
      "heading",
    ),
  )
}
if (baseRegistry === undefined) {
  console.log(
    color(
      `! No se comparó promotedAt con ${baseRef}: falta esa rama o su registro.`,
      "heading",
    ),
  )
}
if (failures) {
  console.error(
    color(
      `✗ ${failures} problema(s). Corregilos antes de subir los cambios; el registro está en ${REVIEW_FINDINGS_REGISTRY}.`,
      "error",
    ),
  )
  process.exitCode = 1
} else {
  console.log(
    color(
      "✓ Cada hallazgo promovido tiene su verificación y el código no los repite.",
      "success",
    ),
  )
}
