import type { Linter } from "eslint"

export const REVIEW_FINDINGS_PLUGIN: string

/** Hallazgo de revisión convertido en regla `review-findings/<id>`. */
export const REVIEW_FINDING_RULES: ReadonlyArray<{
  id: string
  files: string[]
  selectors: string[]
  message: { what: string; why: string; fix: string }
  sample: { file: string; violating: string; compliant: string }
}>

/** Muestras de cada regla del harness: `violating` debe reportar `rule` y `compliant` no. */
export const HARNESS_RULE_SAMPLES: ReadonlyArray<{
  id: string
  rule: string
  file: string
  violating: string
  compliant: string
}>

export const harnessLintConfig: Linter.Config[]
