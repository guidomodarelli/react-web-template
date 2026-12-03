import { createDependencyCruiserConfig } from "@golfo/lint/dependency-cruiser"

const config = createDependencyCruiserConfig({
  tsConfigFileName: "tsconfig.json",
})

/**
 * `src/routeTree.gen.ts` lo genera TanStack Router: importa las rutas y, para registrar los tipos del router,
 * `import type { getRouter } from "./router.tsx"`, que a su vez importa el árbol. Ese ciclo es solo de tipos y lo
 * escribe la herramienta en cada build, así que el archivo generado queda fuera del análisis.
 */
export default {
  ...config,
  options: {
    ...config.options,
    exclude: {
      path: [config.options.exclude.path, String.raw`^src/routeTree\.gen\.ts$`],
    },
  },
}
