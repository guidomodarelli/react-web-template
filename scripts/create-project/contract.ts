import { resolve } from "node:path"
import { z } from "zod"

export const FRAMEWORKS = ["tanstack", "next"] as const
export const TARGETS = ["cloudflare", "vercel"] as const
export const FEATURES = [
  "auth",
  "database",
  "r2",
  "observability",
  "pwa",
] as const
export const DEFAULT_FRAMEWORK = FRAMEWORKS[0]
export const DEFAULT_TARGET = TARGETS[0]
export type Feature = (typeof FEATURES)[number]

const MAX_NAME_LENGTH = 48
const projectSchema = z.strictObject({
  name: z
    .string()
    .max(MAX_NAME_LENGTH)
    .regex(/^[a-z](?:[a-z0-9-]*[a-z0-9])?$/u)
    .refine((name) => !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/u.test(name)),
  outputDir: z
    .string()
    .min(1)
    .refine(
      (directory) => directory.trim().length > 0 && !/\p{Cc}/u.test(directory),
    )
    .optional(),
  framework: z.enum(FRAMEWORKS),
  target: z.enum(TARGETS),
  features: z.array(z.enum(FEATURES)),
})
export type ProjectOptions = z.infer<typeof projectSchema>

/** Archivos relativos y metadatos que cada módulo aporta al proyecto final. */
export type Preset = {
  files: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  scripts?: Record<string, string>
}

const hints: Partial<Record<string, string>> = {
  name: `Usá --name con 1 a ${MAX_NAME_LENGTH} caracteres, empezá con letra minúscula y usá solo letras ASCII minúsculas, números y guiones internos. Evitá nombres reservados del sistema.`,
  outputDir: "Usá --output-dir con un directorio padre existente.",
  framework: `Elegí --framework entre ${FRAMEWORKS.join(", ")}.`,
  target: `Elegí --target entre ${TARGETS.join(", ")}.`,
  features: `Elegí --features entre ${FEATURES.join(", ")}.`,
}

/** Valida el contrato tanto para el asistente como para las invocaciones programáticas. */
export function validateOptions(
  options: unknown,
): asserts options is ProjectOptions {
  const result = projectSchema.safeParse(options)
  if (!result.success) {
    const field = result.error.issues[0].path[0] as string
    throw new Error(hints[field] ?? "Revisá las opciones con --help.", {
      cause: result.error,
    })
  }
  if (result.data.target === "vercel" && result.data.name.includes("---"))
    throw new Error(
      "Vercel no admite tres guiones consecutivos. Elegí otro --name.",
    )
  if (
    result.data.target !== "cloudflare" &&
    result.data.features.includes("r2")
  )
    throw new Error(
      "R2 requiere el binding UPLOADS de Cloudflare. Usá --target cloudflare o quitá r2 de --features.",
    )
}

/** La autenticación necesita la base de datos donde residen sesiones y cuentas. */
export function normalizeOptions(options: ProjectOptions): ProjectOptions {
  validateOptions(options)
  const selected = new Set(options.features)
  if (selected.has("auth")) selected.add("database")
  return {
    ...options,
    features: FEATURES.filter((feature) => selected.has(feature)),
  }
}

/** El nombre validado siempre identifica una sola carpeta hija. */
export function projectPath(options: ProjectOptions): string {
  validateOptions(options)
  return resolve(options.outputDir ?? process.cwd(), options.name)
}
