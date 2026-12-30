import { readFileSync } from "node:fs"
import { dependencies, devDependencies } from "../../../package.json"
import type { Preset, ProjectOptions } from "../contract"
import { layoutFeatures } from "./layout"

function layout(options: ProjectOptions) {
  const integrations = layoutFeatures(options)
  return `import type { Metadata } from "next"
import type { ReactNode } from "react"
${integrations.imports}import "../styles.css"

export const metadata: Metadata = {
  title: "${options.name}",
  description: "Página de inicio de ${options.name}.",
${integrations.manifest ? `  manifest: "${integrations.manifest}",\n` : ""}}

${integrations.themeColor ? `export const viewport = { themeColor: "${integrations.themeColor}" }\n\n` : ""}export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
${integrations.elements}      </body>
    </html>
  )
}
`
}

/** Conserva la portada como componente de servidor y restringe OpenNext a Workers. */
export function nextPreset(options: ProjectOptions): Preset {
  const workers = options.target === "cloudflare"
  const files: Record<string, string> = {
    "src/app/layout.tsx": layout(options),
    "src/app/page.tsx": 'export { Home as default } from "@/components/home"\n',
    "postcss.config.mjs": readFileSync(
      new URL("../../../postcss.config.mjs", import.meta.url),
      "utf8",
    ),
    "next.config.ts": workers
      ? readFileSync(
          new URL("../../../next.config.ts", import.meta.url),
          "utf8",
        )
      : 'import type { NextConfig } from "next"\n\nexport default { reactCompiler: true, agentRules: false, experimental: { agentUpgrade: false } } satisfies NextConfig\n',
  }
  if (workers)
    files["open-next.config.ts"] = readFileSync(
      new URL("../../../open-next.config.ts", import.meta.url),
      "utf8",
    )
  return {
    files,
    dependencies: {
      next: dependencies.next,
      ...(workers
        ? { "@opennextjs/cloudflare": dependencies["@opennextjs/cloudflare"] }
        : {}),
    },
    devDependencies: {
      "@tailwindcss/postcss": devDependencies["@tailwindcss/postcss"],
      "babel-plugin-react-compiler":
        devDependencies["babel-plugin-react-compiler"],
      postcss: devDependencies.postcss,
    },
    scripts: {
      dev: "next dev",
      build: workers
        ? "bun run cf:types && opennextjs-cloudflare build"
        : "next build",
      preview: workers ? "opennextjs-cloudflare preview" : "next start",
    },
  }
}
