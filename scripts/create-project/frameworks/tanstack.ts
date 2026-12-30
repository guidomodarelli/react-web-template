import { dependencies } from "../../../package.json"
import type { Preset, ProjectOptions } from "../contract"
import { layoutFeatures } from "./layout"

const ROUTER = `import { createRouter } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen"

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: true })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
`

const INDEX_ROUTE = `import { createFileRoute } from "@tanstack/react-router"
import { Home } from "@/components/home"

export const Route = createFileRoute("/")({ component: Home })
`

function rootRoute(options: ProjectOptions) {
  const integrations = layoutFeatures(options)
  return `import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router"
import type { ReactNode } from "react"
${integrations.imports}import styles from "../styles.css?url"

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head><HeadContent /></head>
      <body>
        {children}
${integrations.elements}        <Scripts />
      </body>
    </html>
  )
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "${options.name}" },
      { name: "description", content: "Página de inicio de ${options.name}." },
${integrations.themeColor ? `      { name: "theme-color", content: "${integrations.themeColor}" },\n` : ""}    ],
    links: [
      { rel: "stylesheet", href: styles },
${integrations.manifest ? `      { rel: "manifest", href: "${integrations.manifest}" },\n` : ""}    ],
  }),
  component: Outlet,
  shellComponent: Document,
})
`
}

function viteConfig({ target }: ProjectOptions) {
  const workers = target === "cloudflare"
  return `${workers ? 'import { cloudflare } from "@cloudflare/vite-plugin"' : 'import { nitro } from "nitro/vite"'}
import tailwind from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
${workers ? '    cloudflare({ viteEnvironment: { name: "ssr" } }),\n' : ""}    tailwind(),
    tanstackStart(),
${workers ? "" : "    nitro(),\n"}    react({ compiler: { reportDiagnostics: true } }),
  ],
})
`
}

/**
 * Activa React Compiler con Oxc y usa el plugin de Workers o Nitro según el destino.
 *
 * @param options - Opciones de la aplicación que se va a generar.
 * @returns Archivos, dependencias y comandos del preset de TanStack Start.
 */
export function tanstackPreset(options: ProjectOptions): Preset {
  const workers = options.target === "cloudflare"
  return {
    files: {
      "vite.config.ts": viteConfig(options),
      "src/router.tsx": ROUTER,
      "src/routes/__root.tsx": rootRoute(options),
      "src/routes/index.tsx": INDEX_ROUTE,
    },
    dependencies: {
      "@tanstack/react-router": "1.171.0",
      "@tanstack/react-start": "1.170.1",
    },
    devDependencies: {
      "@tailwindcss/vite": dependencies.tailwindcss,
      "@tanstack/router-cli": "1.168.2",
      "@vitejs/plugin-react": "6.3.1",
      "oxc-transform-react": "0.156.0",
      vite: "8.4.2",
      ...(workers
        ? { "@cloudflare/vite-plugin": "1.72.2" }
        : { nitro: "3.0.261211-rc" }),
    },
    scripts: {
      dev: "vite dev",
      build: workers ? "bun run cf:types && vite build" : "vite build",
      preview: workers ? "vite preview" : "node .output/server/index.mjs",
    },
  }
}
