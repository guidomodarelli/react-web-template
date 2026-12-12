import { WIZARD_DIRECTORY, EXAMPLE_NAME, type Flags } from "../arguments"
import {
  FEATURES,
  FRAMEWORKS,
  TARGETS,
  normalizeOptions,
  validateOptions,
  type ProjectOptions,
} from "../contract"
import {
  FEATURE_NAMES,
  FRAMEWORK_NAMES,
  TARGET_NAMES,
  TOOL,
  showPlan,
  colorEnabled,
} from "./display"
import { createPromptSession } from "./vendor/prompts/prompts.mjs"
import { DEFAULT_THEME, promptAvailability } from "./vendor/prompts/style.mjs"

const ACCENT_RED = 0x5e
const ACCENT_GREEN = 0xd7
const ACCENT_BLUE = 0xf4
const THEME = {
  ...DEFAULT_THEME,
  colors: {
    ...DEFAULT_THEME.colors,
    accent: {
      rgb: [ACCENT_RED, ACCENT_GREEN, ACCENT_BLUE],
      ansi256: 81,
      ansi16: 36,
    },
  },
  glyphs: {
    ...DEFAULT_THEME.glyphs,
    question: "◆",
  },
}
const MODULES = {
  auth: { icon: "🔑", description: "Incluye la base de datos" },
  database: { icon: "🗃", description: "PostgreSQL" },
  r2: { icon: "📁", description: "Archivos con Files SDK" },
  observability: { icon: "📊", description: "Diagnóstico de errores" },
  pwa: { icon: "📱", description: "Aplicación instalable" },
}

type Session = ReturnType<typeof createPromptSession>
export function canAsk(flags: Flags) {
  return promptAvailability({
    toolName: TOOL,
    noInput: flags["no-input"] || flags.json || flags.yes,
  }).allowed
}

/** F1 cierra tanto la ayuda como el asistente sin pasar a la pregunta siguiente. */
export async function withSession<Result>(
  prompt: (session: Session) => Promise<Result>,
) {
  let close: () => void
  const stop = new Promise<void>((resolve) => {
    close = resolve
  })
  const session = createPromptSession({
    toolName: TOOL,
    theme: THEME,
    shortcuts: [
      { keys: ["f1"], legend: ["F1", "salir"], action: () => close() },
    ],
    env: colorEnabled(process.stderr)
      ? process.env
      : { ...process.env, NO_COLOR: "1" },
  })
  try {
    return await Promise.race([stop, prompt(session)])
  } finally {
    session.close()
  }
}

async function chooseStack(session: Session, defaults: ProjectOptions) {
  const framework = await session.select({
    message: "Framework",
    flag: "--framework",
    choices: FRAMEWORKS.map((value) => ({
      value,
      label: FRAMEWORK_NAMES[value],
      icon: value === "tanstack" ? "🌴" : "🔺",
      description: value === "tanstack" ? "Vite" : "App Router",
    })),
    defaultValue: defaults.framework,
  })
  const target = await session.select({
    message: "Despliegue",
    flag: "--target",
    choices: TARGETS.map((value) => ({
      value,
      label: TARGET_NAMES[value],
      icon: value === "cloudflare" ? "🌐" : "🚀",
    })),
    defaultValue: defaults.target,
  })
  const features = await session.multiselect({
    message: "Módulos opcionales",
    flag: "--features",
    choices: FEATURES.filter(
      (value) => value !== "r2" || target === "cloudflare",
    ).map((value) => ({
      value,
      label: FEATURE_NAMES[value],
      ...MODULES[value],
    })),
  })
  return { framework, target, features }
}

function validateField(options: unknown) {
  try {
    validateOptions(options)
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : "Revisá el valor."
  }
}

/** Sin flags recorre todas las decisiones. Con flags solo completa el nombre obligatorio. */
export async function askOptions(
  defaults: ProjectOptions,
  { fullWizard, dryRun }: { fullWizard: boolean; dryRun: boolean },
) {
  return withSession(async (session) => {
    const stack = fullWizard ? await chooseStack(session, defaults) : defaults
    const name = await session.text({
      message: "Nombre del proyecto",
      flag: "--name",
      placeholder: EXAMPLE_NAME,
      validate: (value) => validateField({ ...stack, name: value }),
    })
    const outputDir = fullWizard
      ? await session.text({
          message: "Directorio padre",
          flag: "--output-dir",
          defaultValue: WIZARD_DIRECTORY,
          validate: (value) =>
            validateField({ ...stack, name, outputDir: value }),
        })
      : defaults.outputDir
    const options = { ...stack, name, outputDir }
    validateOptions(options)
    const plan = normalizeOptions(options)
    showPlan(plan)
    if (
      !dryRun &&
      !(await session.confirm({
        message: "¿Crear el proyecto?",
        defaultValue: false,
      }))
    )
      return undefined
    return plan
  })
}
