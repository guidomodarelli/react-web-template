// @vitest-environment node
import { spawnSync } from "node:child_process"
import { mkdir, readdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import {
  describeProblem,
  HarnessError,
  LinterOutputError,
  lintWithHarness,
  readRegistry,
  findingFrequencies,
  findPromotionRewrites,
  findRegistryProblems,
  findSampleProblems,
  pendingFindings,
} from "./review-findings"
import { createTemporaryDataDirectory } from "./data-storage"

const reviewRules = ["review-findings/test-body-logic"]
const occurrences = [
  {
    reviewer: "codex",
    url: "https://github.com/example/project/pull/1#discussion_r1",
    at: "2026-11-27T10:00:00Z",
  },
]
const promotedAt = "2026-11-28T00:00:00Z"
const lintFinding = {
  id: "test-body-logic",
  errorType: "Bucles en pruebas",
  occurrences,
  promotedAt,
  verifications: [{ kind: "lint", rule: "review-findings/test-body-logic" }],
}
const registry = (findings: unknown[]) => ({
  description: "Registro de prueba",
  findings,
})
let root = ""

const sampleRule = "review-findings/test-body-logic"
const loopSample =
  'import { expect, it } from "vitest"\nit("suma", () => {\n  for (const value of [1]) expect(value).toBe(1)\n})\n'
const flatSample =
  'import { expect, it } from "vitest"\nit("suma", () => {\n  expect(1).toBe(1)\n})\n'

/** Lintea una muestra en un proyecto temporal propio y devuelve lo que quedó en su `.data/tmp`. */
async function lintSampleInOwnProject() {
  const project = await createTemporaryDataDirectory("review-samples-")
  try {
    await findSampleProblems(
      [
        {
          id: "located",
          rule: sampleRule,
          file: "src/sample.test.ts",
          violating: loopSample,
          compliant: flatSample,
        },
      ],
      { projectDirectory: project },
    )
    return await readdir(join(project, ".data", "tmp"))
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

type SampleProblems = Awaited<ReturnType<typeof findSampleProblems>>
const sampleRuns: {
  ruleProblems: SampleProblems
  unparsableProblems: SampleProblems
  leftovers: string[]
} = { ruleProblems: [], unparsableProblems: [], leftovers: [] }

// Cada corrida de muestras lanza `bun lint` (~4,5 s): las tres arrancan juntas en un solo hook en vez de una
// detrás de otra, y cada una trabaja en su propia carpeta temporal.
beforeAll(async () => {
  const [ruleProblems, unparsableProblems, leftovers] = await Promise.all([
    findSampleProblems([
      {
        id: "well-formed",
        rule: sampleRule,
        file: "src/sample.test.ts",
        violating: loopSample,
        compliant: flatSample,
      },
      {
        id: "never-fires",
        rule: sampleRule,
        file: "src/sample.test.ts",
        violating: flatSample,
        compliant: flatSample,
      },
      {
        id: "overreaches",
        rule: sampleRule,
        file: "src/sample.test.ts",
        violating: loopSample,
        compliant: loopSample,
      },
    ]),
    findSampleProblems([
      {
        id: "unparsable",
        rule: sampleRule,
        file: "src/sample.test.ts",
        violating: loopSample,
        compliant: "export const =\n",
      },
    ]),
    lintSampleInOwnProject(),
  ])
  Object.assign(sampleRuns, { ruleProblems, unparsableProblems, leftovers })
})

beforeEach(async () => {
  root = await createTemporaryDataDirectory("review-registry-")
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "src", "checkout.test.ts"),
    'it("confirma el pedido con el medio de pago que muestra", () => {})\n',
  )
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it("acepta un registro cuyas verificaciones existen y cubre cada regla de hallazgo", async () => {
  const problems = await findRegistryProblems(
    registry([
      lintFinding,
      {
        id: "checkout-payment",
        errorType: "Medio de pago",
        occurrences: [],
        promotedAt,
        verifications: [
          {
            kind: "test",
            file: "src/checkout.test.ts",
            title: "confirma el pedido con el medio de pago que muestra",
          },
        ],
      },
    ]),
    { root, reviewRules },
  )

  expect(problems).toEqual([])
})

it("señala la prueba que ya no existe o cambió de nombre, con cómo corregirlo", async () => {
  const problems = await findRegistryProblems(
    registry([
      lintFinding,
      {
        id: "missing-file",
        errorType: "Archivo borrado",
        occurrences,
        promotedAt,
        verifications: [
          { kind: "e2e", file: "e2e/gone.spec.ts", title: "algo" },
        ],
      },
      {
        id: "renamed-test",
        errorType: "Prueba renombrada",
        occurrences,
        promotedAt,
        verifications: [
          {
            kind: "test",
            file: "src/checkout.test.ts",
            title: "un nombre viejo",
          },
        ],
      },
    ]),
    { root, reviewRules },
  )

  expect(problems).toEqual([
    {
      findingId: "missing-file",
      what: "no existe e2e/gone.spec.ts.",
      why: expect.any(String),
      fix: expect.stringContaining("apuntá a la prueba"),
    },
    {
      findingId: "renamed-test",
      what: "src/checkout.test.ts no tiene una prueba llamada «un nombre viejo».",
      why: expect.any(String),
      fix: expect.stringContaining("actualizá `title`"),
    },
  ])
})

it("exige una verificación o el motivo de pendiente, y que cada regla tenga su hallazgo", async () => {
  const problems = await findRegistryProblems(
    registry([
      {
        id: "no-check",
        errorType: "Sin verificación",
        occurrences,
        verifications: [],
      },
      {
        id: "unknown-rule",
        errorType: "Regla inexistente",
        occurrences,
        promotedAt,
        verifications: [{ kind: "lint", rule: "review-findings/unknown" }],
      },
    ]),
    { root, reviewRules },
  )

  expect(problems.map(({ findingId }) => findingId)).toEqual([
    "no-check",
    "unknown-rule",
    "review-findings/test-body-logic",
  ])
})

it("rechaza un registro mal formado y no inventa pendientes", async () => {
  const malformed = registry([{ id: "Sin Formato" }])

  const problems = await findRegistryProblems(malformed, { root, reviewRules })

  expect(problems).toEqual([
    {
      findingId: "registro",
      what: expect.stringContaining("no tiene el formato esperado"),
      why: expect.any(String),
      fix: expect.any(String),
    },
  ])
  expect(pendingFindings(malformed)).toEqual([])
})

it("lista los hallazgos pendientes con su motivo", () => {
  const pending = pendingFindings(
    registry([
      lintFinding,
      {
        id: "open-pr",
        errorType: "PR abierto",
        occurrences,
        verifications: [],
        pending: "El arreglo todavía no está en main.",
      },
    ]),
  )

  expect(pending).toEqual([
    { id: "open-pr", pending: "El arreglo todavía no está en main." },
  ])
})

describe("muestras de las reglas", () => {
  const rule = sampleRule

  it("detecta una muestra que su regla no marca y otra corregida que marca de más", () => {
    expect(
      sampleRuns.ruleProblems.map(({ findingId, what }) => ({
        findingId,
        what,
      })),
    ).toEqual([
      {
        findingId: "never-fires",
        what: `${rule} no marca su muestra con el error.`,
      },
      {
        findingId: "overreaches",
        what: `${rule} marca también la muestra corregida.`,
      },
    ])
  })
})

it("exige la fecha de promoción de un hallazgo que ya tiene verificación", async () => {
  const { promotedAt: _omitted, ...withoutDate } = lintFinding

  const problems = await findRegistryProblems(registry([withoutDate]), {
    root,
    reviewRules,
  })

  expect(problems.map(({ findingId, what }) => ({ findingId, what }))).toEqual([
    {
      findingId: "test-body-logic",
      what: "el hallazgo tiene verificación pero no `promotedAt`.",
    },
  ])
})

it("cuenta las ocurrencias de cada tipo antes y después de su promoción", () => {
  const recurring = {
    ...lintFinding,
    occurrences: [
      ...occurrences,
      {
        reviewer: "human",
        url: "https://github.com/example/project/pull/2#discussion_r2",
        at: "2026-11-29T09:00:00Z",
      },
    ],
  }

  const frequencies = findingFrequencies(
    registry([
      recurring,
      {
        id: "open-pr",
        errorType: "PR abierto",
        occurrences,
        verifications: [],
        pending: "Todavía no está en main.",
      },
    ]),
  )

  expect(frequencies).toEqual([
    { id: "test-body-logic", promotedAt, before: 1, after: 1, uncovered: 1 },
    { id: "open-pr", promotedAt: undefined, before: 1, after: 0, uncovered: 0 },
  ])
})

describe("muestra que no se puede leer", () => {
  it("rechaza una muestra que no se puede leer en vez de tomarla como corregida", () => {
    expect(sampleRuns.unparsableProblems).toEqual([
      {
        findingId: "unparsable",
        what: expect.stringMatching(
          /^la muestra corregida de review-findings\/test-body-logic no se puede leer: Parsing error/u,
        ),
        why: expect.any(String),
        fix: expect.any(String),
      },
    ])
  })
})

it("acepta `own review` como origen de una ocurrencia y rechaza otro texto que no sea un enlace", async () => {
  const ownReview = {
    ...lintFinding,
    occurrences: [
      { reviewer: "agent", url: "own review", at: "2026-11-27T10:00:00Z" },
    ],
  }
  const unknownSource = {
    ...lintFinding,
    id: "unknown-source",
    occurrences: [
      { reviewer: "agent", url: "revisión propia", at: "2026-11-27T10:00:00Z" },
    ],
  }

  const accepted = await findRegistryProblems(registry([ownReview]), {
    root,
    reviewRules,
  })
  const rejected = await findRegistryProblems(
    registry([ownReview, unknownSource]),
    { root, reviewRules },
  )

  expect(accepted).toEqual([])
  expect(rejected.map(({ findingId }) => findingId)).toEqual(["registro"])
})

it("describe cada problema con qué falló, por qué importa y cómo corregirlo", async () => {
  const problems = await findRegistryProblems(
    registry([
      {
        id: "no-check",
        errorType: "Sin verificación",
        occurrences,
        verifications: [],
      },
    ]),
    { root, reviewRules },
  )

  expect(problems.map(describeProblem)).toEqual([
    "ERROR: [no-check] el hallazgo no tiene verificación automatizada ni motivo de pendiente. " +
      "POR QUÉ: un tipo de error sin verificación depende de que la próxima revisión lo vuelva a ver. " +
      "CÓMO: agregá la regla, prueba o e2e que lo detecta en `verifications`, o explicá en `pending` por qué todavía no se puede.",
    "ERROR: [review-findings/test-body-logic] la regla de hallazgo no figura en el registro. " +
      "POR QUÉ: una regla sin entrada no deja rastro de qué revisión la originó ni cuándo se promovió. " +
      "CÓMO: agregá su hallazgo a docs/review-findings.json con las revisiones donde apareció.",
  ])
})

describe("ubicación de las muestras", () => {
  it("crea las muestras en .data/tmp del proyecto y las borra al terminar", () => {
    expect(sampleRuns.leftovers).toEqual([])
  })
})

const HARNESS_FORMAT = /^ERROR: .+ POR QUÉ: .+ CÓMO: .+/su

it("informa con qué, por qué y cómo un registro que no existe o no es JSON", async () => {
  const brokenRegistry = join(root, "review-findings.json")
  await writeFile(brokenRegistry, '{ "findings": [ }')

  const missing = await readRegistry(join(root, "missing.json")).catch(
    (error: unknown) => error,
  )
  const broken = await readRegistry(brokenRegistry).catch(
    (error: unknown) => error,
  )

  expect(missing).toBeInstanceOf(HarnessError)
  expect(missing).toMatchObject({
    code: "registry_unreadable",
    message: expect.stringMatching(HARNESS_FORMAT),
  })
  expect(broken).toMatchObject({
    code: "registry_not_json",
    message: expect.stringMatching(HARNESS_FORMAT),
  })
})

it("informa con qué, por qué y cómo un linter que no arranca o no devuelve JSON", async () => {
  const notStarted = await lintWithHarness(join(root, "missing-directory"), [
    ".",
  ]).catch((error: unknown) => error)
  const noReport = new LinterOutputError({
    command: "bun lint -f json .",
    cwd: root,
    exitCode: 1,
    stderr: "error: unknown command lint",
    cause: new SyntaxError("Unexpected end of JSON input"),
  })

  expect(notStarted).toMatchObject({
    code: "lint_not_started",
    message: expect.stringMatching(HARNESS_FORMAT),
  })
  expect(noReport.message).toMatch(HARNESS_FORMAT)
  expect(noReport.message).toContain("`bun lint -f json .`")
  expect(noReport.message).toContain("error: unknown command lint")
})

const REPORT_SCRIPT = fileURLToPath(
  new URL("./report-review-findings.ts", import.meta.url),
)

/** Deja el registro de la prueba en `docs/`, o ninguno cuando `content` es `undefined`. */
const prepareRegistry = async (content: string | undefined) => {
  await mkdir(join(root, "docs"), { recursive: true })
  await Promise.all(
    [content]
      .filter((text) => text !== undefined)
      .map((text) =>
        writeFile(join(root, "docs", "review-findings.json"), text),
      ),
  )
}

it.each([
  { case: "ausente", registry: undefined },
  { case: "con JSON inválido", registry: '{ "findings": [ }' },
  { case: "con formato inválido", registry: '{ "findings": [{ "id": 1 }] }' },
])(
  "el reporte --json falla con qué, por qué y cómo ante un registro $case",
  async ({ registry: content }) => {
    await prepareRegistry(content)

    const result = spawnSync("bun", [REPORT_SCRIPT, "--json"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1" },
    })

    expect(result.status).not.toBe(0)
    expect(result.stdout).toBe("")
    expect(result.stderr).toMatch(HARNESS_FORMAT)
  },
)

it("una ampliación en extendedAt cubre las ocurrencias anteriores a ella sin mover la promoción", () => {
  const extended = {
    ...lintFinding,
    occurrences: [
      ...occurrences,
      {
        reviewer: "codex",
        url: "https://github.com/example/project/pull/3#discussion_r3",
        at: "2026-11-29T09:00:00Z",
      },
    ],
    extendedAt: ["2026-11-29T10:00:00Z"],
  }

  expect(findingFrequencies(registry([extended]))).toEqual([
    { id: "test-body-logic", promotedAt, before: 1, after: 1, uncovered: 0 },
  ])
})

it("rechaza una ampliación anterior a la promoción", async () => {
  const outOfOrder = { ...lintFinding, extendedAt: ["2026-11-27T00:00:00Z"] }

  const problems = await findRegistryProblems(registry([outOfOrder]), {
    root,
    reviewRules,
  })

  expect(problems).toEqual([
    expect.objectContaining({
      findingId: "test-body-logic",
      what: expect.stringContaining("extendedAt"),
    }),
  ])
})

it("marca una fecha de promoción movida a después de la de main y acepta volver a una anterior", () => {
  const base = registry([lintFinding])
  const later = registry([
    { ...lintFinding, promotedAt: "2026-11-29T00:00:00Z" },
  ])
  const earlier = registry([
    { ...lintFinding, promotedAt: "2026-11-27T12:00:00Z" },
  ])

  const rewrites = findPromotionRewrites(later, base)

  expect(rewrites.map(describeProblem)).toEqual([
    expect.stringMatching(/^ERROR: .+ POR QUÉ: .+ CÓMO: .+extendedAt/su),
  ])
  expect(findPromotionRewrites(earlier, base)).toEqual([])
})
