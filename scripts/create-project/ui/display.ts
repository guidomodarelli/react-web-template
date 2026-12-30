import {
  isContinuousIntegration,
  paint,
  STATUS_SYMBOL,
  supportsColor,
} from "../../terminal"
import { COMMAND, VERSION } from "../arguments"
import { projectPath, type Feature, type ProjectOptions } from "../contract"
import { isAgentSession } from "./vendor/prompts/style.mjs"

export const TOOL = "init-app"
const BANNER = "▀█▀ █▄ █ ▀█▀ ▀█▀   ▄▀█ █▀█ █▀█\n▄█▄ █ ▀█ ▄█▄  █    █▀█ █▀▀ █▀▀"
const DESCRIPTION = `v${VERSION} · Creá un proyecto React.`
export const FRAMEWORK_NAMES = {
  tanstack: "TanStack Start",
  next: "Next.js 16.5",
}
export const TARGET_NAMES = {
  cloudflare: "Cloudflare Workers",
  vercel: "Vercel",
}
export const FEATURE_NAMES: Record<Feature, string> = {
  auth: "Better Auth",
  database: "Drizzle + Neon",
  r2: "Cloudflare R2",
  observability: "Observabilidad",
  pwa: "PWA",
}

export function colorEnabled(stream: NodeJS.WriteStream) {
  return (
    stream.isTTY &&
    supportsColor(stream) &&
    !isAgentSession(TOOL) &&
    !isContinuousIntegration() &&
    !["0", "false"].includes(process.env.FORCE_COLOR?.toLowerCase() ?? "")
  )
}

export function heading({
  colored,
  columns,
}: {
  colored: boolean
  columns: number
}) {
  const title =
    colored && columns > BANNER.split("\n")[0].length ? BANNER : COMMAND
  return `${paint(title, "heading", colored)}\n${DESCRIPTION}`
}

export function step(title: string) {
  const colored = colorEnabled(process.stderr)
  console.error(
    `${paint(STATUS_SYMBOL.done, "success", colored)} ${paint(title, "heading", colored)}`,
  )
}

/** El mismo plan se muestra al confirmar y al simular, incluida la base requerida por Better Auth. */
export function showPlan(options: ProjectOptions) {
  const colored = colorEnabled(process.stderr)
  const modules = options.features.map((feature) => FEATURE_NAMES[feature])
  const entries = [
    ["Carpeta", projectPath(options)],
    ["Framework", FRAMEWORK_NAMES[options.framework]],
    ["Destino", TARGET_NAMES[options.target]],
    ["Base", "React Compiler, Tailwind CSS y ReUI con UI SDK de Vercel"],
    ["Opcionales", modules.join(", ") || "Ninguno"],
  ]
  for (const [label, value] of entries)
    console.error(
      `  ${paint(label.padEnd("Opcionales".length), "heading", colored)}  ${value}`,
    )
}
