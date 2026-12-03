import { createDependencyCruiserConfig } from "@golfo/lint/dependency-cruiser"

/**
 * Configuración de dependency-cruiser (`golfo-lint architecture`). La compartida de @golfo/lint ya deja fuera los
 * módulos generados, como `src/routeTree.gen.ts` de TanStack Router.
 */
export default createDependencyCruiserConfig({
  tsConfigFileName: "tsconfig.json",
})
