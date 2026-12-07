import type { Linter } from "eslint"

export const REVIEW_FINDINGS_PLUGIN: string

/** Hallazgo de revisión convertido en regla `review-findings/<id>`. */
export const REVIEW_FINDING_RULES: ReadonlyArray<{
  id: string
  files: string[]
  selectors: string[]
  /** Condición extra sobre el nodo que marcó el selector. */
  when?: (node: unknown) => boolean
  message: { what: string; why: string; fix: string }
  sample: { file: string; violating: string; compliant: string }
}>

/** Muestras de cada regla del harness: `violating` debe reportar `rule` y `compliant` no. */
export const HARNESS_RULE_SAMPLES: ReadonlyArray<{
  id: string
  rule: string
  file: string
  compliantFile?: string
  violating: string
  compliant: string
}>

export const harnessLintConfig: Linter.Config[]
