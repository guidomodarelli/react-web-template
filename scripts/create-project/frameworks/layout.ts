import type { ProjectOptions } from "../contract"
import { MANIFEST_URL, THEME_COLOR } from "../features/pwa"

const COMPONENTS = [
  { feature: "observability", name: "Observability", module: "observability" },
  { feature: "pwa", name: "InstallApp", module: "install-app" },
] as const

/** Mantiene los imports y el montaje de las integraciones en el mismo orden para ambas raíces. */
export function layoutFeatures({ features }: ProjectOptions) {
  const selected = COMPONENTS.filter(({ feature }) =>
    features.includes(feature),
  )
  return {
    imports: selected
      .map(
        ({ name, module }) =>
          `import { ${name} } from "@/components/${module}"\n`,
      )
      .join(""),
    elements: selected.map(({ name }) => `        <${name} />\n`).join(""),
    manifest: features.includes("pwa") ? MANIFEST_URL : undefined,
    themeColor: features.includes("pwa") ? THEME_COLOR : undefined,
  }
}
