import { execFile } from "node:child_process"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { z } from "zod"
import { createTemporaryDataDirectory } from "./data-storage"

const run = promisify(execFile)

/** Configuración de lint con solo las reglas del harness (hallazgos promovidos y límites entre capas). */
export const HARNESS_LINT_CONFIG = fileURLToPath(
  new URL("./lint/harness.eslint.config.js", import.meta.url),
)
export const REVIEW_FINDINGS_REGISTRY = "docs/review-findings.json"
/** El reporte JSON de todo el repositorio supera el búfer de 1 MiB que execFile usa por defecto. */
const LINT_OUTPUT_LIMIT_BYTES = 67_108_864

const verificationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("lint"), rule: z.string().min(1) }),
  z.object({
    kind: z.enum(["test", "e2e"]),
    file: z.string().min(1),
    title: z.string().min(1),
  }),
  z.object({ kind: z.literal("script"), file: z.string().min(1) }),
])

/**
 * Instante UTC sin fracciones (`2026-11-28T16:03:06Z`). Con un único formato, comparar el texto ordena los instantes
 * sin convertirlos.
 */
const instantSchema = z.iso.datetime({ precision: 0 })

/** Origen de una ocurrencia que salió de la revisión propia del agente, sin comentario que enlazar. */
const OWN_REVIEW = "own review"

const registrySchema = z.object({
  description: z.string(),
  findings: z.array(
    z.object({
      id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
      errorType: z.string().min(1),
      occurrences: z.array(
        z.object({
          reviewer: z.enum(["codex", "claude", "human", "agent"]),
          url: z.union([z.url(), z.literal(OWN_REVIEW)]),
          at: instantSchema,
        }),
      ),
      promotedAt: instantSchema.optional(),
      /** Instantes en que se amplió la verificación después de una ocurrencia posterior; `promotedAt` no cambia. */
      extendedAt: z.array(instantSchema).optional(),
      verifications: z.array(verificationSchema),
      pending: z.string().min(1).optional(),
    }),
  ),
})

/**
 * Arma el mensaje de una falla del propio control, en el mismo formato que los problemas que reporta: qué falló,
 * por qué importa y cómo corregirlo.
 */
export function harnessMessage({
  what,
  why,
  fix,
}: {
  what: string
  why: string
  fix: string
}) {
  return `ERROR: ${what} POR QUÉ: ${why} CÓMO: ${fix}`
}

/** Falla del propio control de hallazgos, con un código estable y el error original como causa. */
export class HarnessError extends Error {
  readonly code: string
  constructor(
    code: string,
    message: { what: string; why: string; fix: string },
    options?: { cause: unknown },
  ) {
    super(harnessMessage(message), options)
    this.code = code
  }
}

/** Lee y parsea el registro de hallazgos; un archivo que falta o no es JSON es una falla del control. */
export async function readRegistry(
  registryPath = REVIEW_FINDINGS_REGISTRY,
): Promise<unknown> {
  let content: string
  try {
    content = await readFile(registryPath, "utf8")
  } catch (error) {
    throw new HarnessError(
      "registry_unreadable",
      {
        what: `no se pudo leer ${registryPath}.`,
        why: "sin el registro no se sabe qué tipos de error ya tienen verificación.",
        fix: "corré el control desde la raíz del repositorio o restaurá el archivo.",
      },
      { cause: error },
    )
  }
  try {
    return JSON.parse(content) as unknown
  } catch (error) {
    throw new HarnessError(
      "registry_not_json",
      {
        what: `${registryPath} no es JSON válido (${error instanceof Error ? error.message : String(error)}).`,
        why: "con un registro que no se puede leer el control no comprueba ninguna verificación.",
        fix: "corregí la sintaxis del archivo, por ejemplo una coma o una comilla de más.",
      },
      { cause: error },
    )
  }
}

/** Un problema del registro, con lo que hace falta para corregirlo sin leer el código del control. */
export interface RegistryProblem {
  findingId: string
  what: string
  /** Por qué importa, para que quien corrige entienda qué arriesga dejarlo. */
  why: string
  fix: string
}

/** Formatea un problema como lo leen las personas y los agentes: qué pasa, por qué importa y cómo se corrige. */
export function describeProblem({
  findingId,
  what,
  why,
  fix,
}: RegistryProblem) {
  return `ERROR: [${findingId}] ${what} POR QUÉ: ${why} CÓMO: ${fix}`
}

type Finding = z.infer<typeof registrySchema>["findings"][number]
type Verification = Finding["verifications"][number]
type FileVerification = Exclude<Verification, { kind: "lint" }>

/** Problemas de una entrada que no dependen del repositorio: tiene que tener verificación o motivo, no ambos. */
function entryProblems({
  id,
  verifications,
  pending,
  promotedAt,
  extendedAt = [],
}: Finding): RegistryProblem[] {
  if (
    promotedAt &&
    extendedAt.some(
      (instant, index) => instant <= (extendedAt[index - 1] ?? promotedAt),
    )
  ) {
    return [
      {
        findingId: id,
        what: "`extendedAt` tiene un instante anterior a `promotedAt` o a la ampliación previa.",
        why: "cada ampliación sigue a la promoción y a las anteriores; fuera de orden, la frecuencia cuenta mal qué ocurrencias quedaron cubiertas.",
        fix: "ordená `extendedAt` de la más vieja a la más nueva y dejá `promotedAt` con la fecha de la primera verificación.",
      },
    ]
  }
  if (verifications.length && !promotedAt) {
    return [
      {
        findingId: id,
        what: "el hallazgo tiene verificación pero no `promotedAt`.",
        why: "sin la fecha de promoción no se puede comparar cuántas veces apareció el tipo antes y después de verificarlo.",
        fix: "anotá en `promotedAt` el instante UTC en que la verificación llegó a main (o el del commit que la agrega).",
      },
    ]
  }
  if (!verifications.length && !pending) {
    return [
      {
        findingId: id,
        what: "el hallazgo no tiene verificación automatizada ni motivo de pendiente.",
        why: "un tipo de error sin verificación depende de que la próxima revisión lo vuelva a ver.",
        fix: "agregá la regla, prueba o e2e que lo detecta en `verifications`, o explicá en `pending` por qué todavía no se puede.",
      },
    ]
  }
  if (verifications.length && pending) {
    return [
      {
        findingId: id,
        what: "tiene verificaciones y además figura como pendiente.",
        why: "el registro dice a la vez que el tipo está cubierto y que no, y no se sabe cuál vale.",
        fix: "borrá `pending` si la verificación ya lo cubre.",
      },
    ]
  }
  return []
}

/** Lee el archivo de una verificación; `undefined` si no existe. */
async function readVerificationFile(
  root: string,
  findingId: string,
  file: string,
) {
  try {
    return await readFile(join(root, file), "utf8")
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined
    throw new HarnessError(
      "verification_unreadable",
      {
        what: `no se pudo leer ${file}, la verificación del hallazgo ${findingId}.`,
        why: "sin leer el archivo no se puede confirmar que la prueba registrada siga existiendo.",
        fix: "revisá los permisos del archivo o si otro proceso lo tiene bloqueado, y volvé a correr el control.",
      },
      { cause: error },
    )
  }
}

/** Comprueba que el archivo de una prueba o script exista y que la prueba nombrada siga ahí. */
async function fileVerificationProblems(
  root: string,
  findingId: string,
  verification: FileVerification,
): Promise<RegistryProblem[]> {
  const content = await readVerificationFile(root, findingId, verification.file)
  if (content === undefined)
    return [
      {
        findingId,
        what: `no existe ${verification.file}.`,
        why: "el registro promete una verificación que ya no corre.",
        fix: "apuntá a la prueba que cubre el hallazgo o restaurala.",
      },
    ]
  if (verification.kind === "script" || content.includes(verification.title))
    return []
  return [
    {
      findingId,
      what: `${verification.file} no tiene una prueba llamada «${verification.title}».`,
      why: "el registro promete una prueba que ya no corre con ese nombre.",
      fix: "si la prueba cambió de nombre, actualizá `title`; si se borró, restaurala o registrá la que la reemplaza.",
    },
  ]
}

/** Comprueba que la regla de lint de una verificación exista en el plugin de hallazgos. */
function lintVerificationProblems(
  findingId: string,
  rule: string,
  reviewRules: readonly string[],
): RegistryProblem[] {
  if (reviewRules.includes(rule)) return []
  return [
    {
      findingId,
      what: `la regla ${rule} no existe en scripts/lint/harness-rules.js.`,
      why: "el registro promete una regla de lint que no se ejecuta.",
      fix: "agregala a REVIEW_FINDING_RULES con su mensaje y su muestra, o corregí el nombre.",
    },
  ]
}

/** El problema de un registro que no cumple el esquema. */
const formatProblem = (error: z.ZodError): RegistryProblem => ({
  findingId: "registro",
  what: `${REVIEW_FINDINGS_REGISTRY} no tiene el formato esperado: ${z.prettifyError(error).replaceAll("\n", " ")}`,
  why: "con un registro mal formado el control no puede comprobar ninguna verificación.",
  fix: "corregí la entrada según el esquema de scripts/review-findings.ts.",
})

/** El problema de formato del registro, o `undefined` si cumple el esquema. */
export function registryFormatProblem(
  raw: unknown,
): RegistryProblem | undefined {
  const parsed = registrySchema.safeParse(raw)
  return parsed.success ? undefined : formatProblem(parsed.error)
}

/**
 * Valida el registro contra el repositorio: cada hallazgo apunta a una verificación que existe (una regla del harness,
 * o un archivo con la prueba nombrada) o explica por qué sigue pendiente, y cada regla de hallazgo tiene su entrada.
 * @param raw Contenido de docs/review-findings.json ya parseado como JSON.
 * @param context `root` del repositorio y las reglas `review-findings/*` que define scripts/lint/harness-rules.js.
 */
export async function findRegistryProblems(
  raw: unknown,
  context: { root: string; reviewRules: readonly string[] },
): Promise<RegistryProblem[]> {
  const parsed = registrySchema.safeParse(raw)
  if (!parsed.success) return [formatProblem(parsed.error)]
  const { findings } = parsed.data
  const duplicated = findings.filter(
    ({ id }, index) => findings.findIndex((other) => other.id === id) !== index,
  )
  const registeredRules = new Set(
    findings.flatMap(({ verifications }) =>
      verifications.flatMap((verification) =>
        verification.kind === "lint" ? [verification.rule] : [],
      ),
    ),
  )
  const verificationProblems = await Promise.all(
    findings.flatMap(({ id, verifications }) =>
      verifications.map((verification) =>
        verification.kind === "lint"
          ? Promise.resolve(
              lintVerificationProblems(
                id,
                verification.rule,
                context.reviewRules,
              ),
            )
          : fileVerificationProblems(context.root, id, verification),
      ),
    ),
  )
  return [
    ...duplicated.map(({ id }) => ({
      findingId: id,
      what: "el identificador está repetido.",
      why: "dos entradas con el mismo id mezclan las ocurrencias y las verificaciones de tipos distintos.",
      fix: "uní las dos entradas o renombrá una.",
    })),
    ...findings.flatMap(entryProblems),
    ...verificationProblems.flat(),
    ...context.reviewRules
      .filter((rule) => !registeredRules.has(rule))
      .map((rule) => ({
        findingId: rule,
        what: "la regla de hallazgo no figura en el registro.",
        why: "una regla sin entrada no deja rastro de qué revisión la originó ni cuándo se promovió.",
        fix: `agregá su hallazgo a ${REVIEW_FINDINGS_REGISTRY} con las revisiones donde apareció.`,
      })),
  ]
}

/** Frecuencia de un tipo de error antes y después de convertirlo en verificación. */
export interface FindingFrequency {
  id: string
  promotedAt: string | undefined
  before: number
  after: number
  /** Ocurrencias posteriores a la última ampliación: la verificación todavía no las cubre. */
  uncovered: number
}

/**
 * Cuenta las ocurrencias de cada tipo antes y después de su promoción. Una ocurrencia posterior muestra que la
 * verificación no alcanzó y tiene una brecha. Un registro inválido no tiene frecuencias.
 */
export function findingFrequencies(raw: unknown): FindingFrequency[] {
  const parsed = registrySchema.safeParse(raw)
  if (!parsed.success) return []
  return parsed.data.findings.map(
    ({ id, occurrences, promotedAt, extendedAt = [] }) => {
      const after = promotedAt
        ? occurrences.filter(({ at }) => at > promotedAt).length
        : 0
      const coveredUntil = extendedAt.at(-1) ?? promotedAt
      const uncovered = coveredUntil
        ? occurrences.filter(({ at }) => at > coveredUntil).length
        : 0
      return {
        id,
        promotedAt,
        before: occurrences.length - after,
        after,
        uncovered,
      }
    },
  )
}

/**
 * Problemas de las fechas de promoción que se movieron a una fecha posterior (o se borraron) respecto de otra versión
 * del registro (la de main). `promotedAt` es la fecha de la primera verificación: moverla hace que una ocurrencia
 * posterior, que mostró un hueco, cuente como anterior y la frecuencia la esconda (hallazgo `promotion-date-rewritten`).
 */
export function findPromotionRewrites(
  current: unknown,
  previous: unknown,
): RegistryProblem[] {
  const currentRegistry = registrySchema.safeParse(current)
  const previousRegistry = registrySchema.safeParse(previous)
  if (!currentRegistry.success || !previousRegistry.success) return []
  const previousPromotions = new Map(
    previousRegistry.data.findings.map(({ id, promotedAt }) => [
      id,
      promotedAt,
    ]),
  )
  return currentRegistry.data.findings.flatMap(({ id, promotedAt }) => {
    const before = previousPromotions.get(id)
    // Adelantarla para volver a la promoción original sí se puede: solo una fecha posterior esconde ocurrencias.
    if (
      before === undefined ||
      (promotedAt !== undefined && promotedAt <= before)
    )
      return []
    return [
      {
        findingId: id,
        what: `\`promotedAt\` pasó de ${before} a ${promotedAt ?? "(nada)"}, una fecha posterior o ninguna.`,
        why: "moverla hace que las ocurrencias posteriores a la promoción original cuenten como anteriores y la frecuencia esconda el hueco que mostraron.",
        fix: `volvé a ${before} y anotá la ampliación de la verificación en \`extendedAt\`.`,
      },
    ]
  })
}

/** Rama contra la que se comparan las fechas de promoción. CI la trae con `git fetch origin main`. */
export const DEFAULT_BASE_REF = "origin/main"

/**
 * El registro de otra versión del repositorio (`git show <ref>:docs/review-findings.json`), o `undefined` si Git, la
 * rama o el archivo no están: la comparación se saltea con un aviso en vez de fallar en un clon sin esa rama.
 */
export async function readBaseRegistry(
  ref: string,
  cwd = process.cwd(),
): Promise<unknown> {
  try {
    const { stdout } = await run(
      "git",
      ["show", `${ref}:${REVIEW_FINDINGS_REGISTRY}`],
      { cwd, windowsHide: true, maxBuffer: LINT_OUTPUT_LIMIT_BYTES },
    )
    return JSON.parse(stdout) as unknown
  } catch {
    // Sin la rama base (un clon superficial, un registro nuevo) no hay nada con qué comparar; el control lo avisa.
    return undefined
  }
}

/** Hallazgos sin verificación todavía, para mostrarlos como aviso sin bloquear. Un registro inválido no tiene. */
export function pendingFindings(raw: unknown) {
  const parsed = registrySchema.safeParse(raw)
  return parsed.success
    ? parsed.data.findings.flatMap(({ id, pending }) =>
        pending ? [{ id, pending }] : [],
      )
    : []
}

const STALE_SUPPRESSIONS = /suppressions left that do not occur anymore/u

/**
 * eslint-suppressions.json todavía cuenta errores que ya se corrigieron. Se exige podarlo para que el umbral de
 * errores tolerados baje con cada arreglo y no deje lugar a uno nuevo.
 */
export class StaleSuppressionsError extends Error {
  readonly code = "stale_lint_suppressions"
  constructor(options: { cause: unknown }) {
    super(
      "ERROR: eslint-suppressions.json registra errores que ya no existen. POR QUÉ: el umbral de errores tolerados no bajó y dejaría pasar uno nuevo. CÓMO: ejecutá bun lint --prune-suppressions y commiteá el archivo.",
      options,
    )
  }
}

const STDERR_EXCERPT_LENGTH = 500

/**
 * `bun lint` terminó sin un reporte JSON, por ejemplo porque el Bun instalado no trae el linter. El mensaje nombra
 * el comando, el código de salida y el comienzo de stderr para que se vea la causa sin volver a correrlo.
 */
export class LinterOutputError extends HarnessError {
  constructor({
    command,
    cwd,
    exitCode,
    stderr,
    cause,
  }: {
    command: string
    cwd: string
    exitCode: number
    stderr: string
    cause: unknown
  }) {
    const excerpt = stderr.trim().slice(0, STDERR_EXCERPT_LENGTH) || "(vacío)"
    super(
      "lint_output_not_json",
      {
        what: `\`${command}\` en ${cwd} salió con código ${String(exitCode)} sin un reporte JSON (stderr: ${excerpt}).`,
        why: "sin el reporte del linter no se sabe si las reglas promovidas encontraron errores.",
        fix: "usá la versión de Bun de .bun-version, que incluye bun lint, y corré el comando a mano para ver su salida.",
      },
      { cause },
    )
  }
}

interface LintMessage {
  ruleId: string | null
  message: string
  line: number
}
interface LintFileResult {
  filePath: string
  messages: LintMessage[]
}

/**
 * Corre `bun lint` con la configuración del harness y devuelve los reportes por archivo.
 * `bun lint` sale con 1 cuando encuentra errores, así que se lee su JSON también en ese caso.
 */
export async function lintWithHarness(
  cwd: string,
  targets: readonly string[],
): Promise<LintFileResult[]> {
  const args = [
    "lint",
    "--no-config-lookup",
    "-c",
    HARNESS_LINT_CONFIG,
    "-f",
    "json",
    ...targets,
  ]
  const output = await run("bun", args, {
    cwd,
    windowsHide: true,
    maxBuffer: LINT_OUTPUT_LIMIT_BYTES,
  })
    .then(({ stdout, stderr }) => ({ stdout, stderr, exitCode: 0 }))
    .catch((error: unknown) => {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 1 &&
        "stdout" in error &&
        typeof error.stdout === "string"
      ) {
        return {
          stdout: error.stdout,
          stderr:
            "stderr" in error && typeof error.stderr === "string"
              ? error.stderr
              : "",
          exitCode: 1,
        }
      }
      if (
        error &&
        typeof error === "object" &&
        "stderr" in error &&
        typeof error.stderr === "string" &&
        STALE_SUPPRESSIONS.test(error.stderr)
      ) {
        throw new StaleSuppressionsError({ cause: error })
      }
      throw new HarnessError(
        "lint_not_started",
        {
          what: `no se pudo correr \`bun ${args.join(" ")}\` en ${cwd} (${error instanceof Error ? error.message : String(error)}).`,
          why: "sin el linter no se pueden probar las reglas promovidas ni buscar sus errores.",
          fix: "instalá la versión de Bun de .bun-version, comprobá que el directorio exista y volvé a correr el control.",
        },
        { cause: error },
      )
    })
  try {
    return JSON.parse(output.stdout) as LintFileResult[]
  } catch (error) {
    throw new LinterOutputError({
      command: ["bun", ...args].join(" "),
      cwd,
      exitCode: output.exitCode,
      stderr: output.stderr,
      cause: error,
    })
  }
}

/** Muestra de una regla: `violating` debe reportar `rule` y `compliant` no. */
export interface HarnessRuleSample {
  id: string
  rule: string
  file: string
  compliantFile?: string
  violating: string
  compliant: string
}

const SAMPLE_VARIANT_LABEL = {
  violating: "con el error",
  compliant: "corregida",
} as const

/**
 * Problemas de una variante de una muestra. Un error de parseo no trae `ruleId`: si no se rechaza antes, una muestra
 * corregida que no se puede leer pasa como si la regla la aceptara (hallazgo `unparsed-sample-accepted`).
 */
function sampleVariantProblems(
  sample: HarnessRuleSample,
  variant: keyof typeof SAMPLE_VARIANT_LABEL,
  messages: readonly LintMessage[],
): RegistryProblem[] {
  const parseError = messages.find(({ ruleId }) => ruleId === null)
  if (parseError) {
    return [
      {
        findingId: sample.id,
        what: `la muestra ${SAMPLE_VARIANT_LABEL[variant]} de ${sample.rule} no se puede leer: ${parseError.message}`,
        why: "un error de parseo no prueba nada sobre la regla: una muestra que no se lee pasaría como corregida.",
        fix: "corregí la sintaxis de la muestra en scripts/lint/harness-rules.js.",
      },
    ]
  }
  const reported = messages.some(({ ruleId }) => ruleId === sample.rule)
  if (variant === "violating" && !reported) {
    return [
      {
        findingId: sample.id,
        what: `${sample.rule} no marca su muestra con el error.`,
        why: "una regla que no marca su propio ejemplo no detectaría el error en el código.",
        fix: "revisá el selector o los archivos de la regla en scripts/lint/harness-rules.js.",
      },
    ]
  }
  if (variant === "compliant" && reported) {
    return [
      {
        findingId: sample.id,
        what: `${sample.rule} marca también la muestra corregida.`,
        why: "una regla que castiga la corrección que recomienda obliga a desactivarla o a esquivarla.",
        fix: "acotá la regla para que no castigue la corrección que recomienda su mensaje.",
      },
    ]
  }
  return []
}

/** Dónde se escribe una muestra: su archivo con el id delante, para lintear todas las muestras juntas. */
function samplePath(
  { id, file, compliantFile }: HarnessRuleSample,
  variant: keyof typeof SAMPLE_VARIANT_LABEL,
) {
  const location = variant === "compliant" ? (compliantFile ?? file) : file
  return join(dirname(location), `${id}.${basename(location)}`)
}

/**
 * Lintea las muestras en dos directorios temporales (con el error y corregidas) para probar que cada regla falla sin
 * el arreglo y acepta la corrección. Devuelve un problema por muestra que no se comporta así.
 */
export async function findSampleProblems(
  samples: readonly HarnessRuleSample[],
  { projectDirectory = process.cwd() } = {},
) {
  // En .data/tmp con su PID dueño, para que data:clean lo recupere si la corrida se corta.
  const workspace = await createTemporaryDataDirectory(
    "review-findings-",
    projectDirectory,
  )
  try {
    const reports = await Promise.all(
      (["violating", "compliant"] as const).map(async (variant) => {
        const variantRoot = join(workspace, variant)
        await Promise.all(
          samples.map(async (sample) => {
            await mkdir(
              dirname(join(variantRoot, samplePath(sample, variant))),
              {
                recursive: true,
              },
            )
            await writeFile(
              join(variantRoot, samplePath(sample, variant)),
              sample[variant],
            )
          }),
        )
        // The whole variant directory: one path per sample would pass the command-line limit of Windows.
        const report = await lintWithHarness(variantRoot, ["."])
        /** The messages lint reported for the sample's own file. */
        return (sample: HarnessRuleSample) =>
          report
            .filter(
              ({ filePath }) =>
                resolve(filePath) ===
                resolve(variantRoot, samplePath(sample, variant)),
            )
            .flatMap(({ messages }) => messages)
      }),
    )
    const [violatingMessages, compliantMessages] = reports
    return samples.flatMap((sample) => [
      ...sampleVariantProblems(sample, "violating", violatingMessages(sample)),
      ...sampleVariantProblems(sample, "compliant", compliantMessages(sample)),
    ])
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
}
