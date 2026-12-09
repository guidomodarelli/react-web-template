import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { mainScreens, NON_SCREEN_ROUTE_PREFIX } from "./main-screens"

const ROUTE_TREE_FILE = "src/routeTree.gen.ts"

/** Rutas de `FileRoutesByFullPath` en el árbol generado por TanStack Router. */
function readRoutes(): string[] {
  const source = readFileSync(ROUTE_TREE_FILE, "utf8")
  const block = /interface FileRoutesByFullPath \{([^}]*)\}/.exec(source)
  return [...(block?.[1] ?? "").matchAll(/'([^']+)':/g)].map(
    (match) => match[1],
  )
}

const isScreen = (route: string) =>
  route !== NON_SCREEN_ROUTE_PREFIX &&
  !route.startsWith(`${NON_SCREEN_ROUTE_PREFIX}/`)

describe("registro de pantallas principales", () => {
  it("lee las rutas del árbol generado", () => {
    expect(
      readRoutes().length,
      `ERROR: no se pudieron leer las rutas de ${ROUTE_TREE_FILE}. POR QUÉ: sin ellas el control de pantallas registradas no compara nada y daría por buena cualquier ruta nueva. CÓMO: corré bun run dev o bun run build para regenerar el árbol, o ajustá readRoutes en tests/browser/main-screens.test.ts si TanStack Router cambió el formato.`,
    ).toBeGreaterThan(0)
  })

  it("tiene una entrada por cada pantalla del router", () => {
    const registered = new Set(mainScreens.map((screen) => screen.route))
    const missing = readRoutes()
      .filter(isScreen)
      .filter((route) => !registered.has(route))

    expect(
      missing,
      `ERROR: ${missing.join(", ")} no está en el registro de pantallas principales. POR QUÉ: sin entrada nadie comprueba que su protagonista se vea sin scroll, el costo de su tarea frecuente ni los nombres de sus botones de ícono. CÓMO: sumá la ruta a mainScreens en tests/browser/main-screens.ts con su protagonista, su tarea frecuente y su máximo de clics (ver «Lo principal primero» en AGENTS.md).`,
    ).toEqual([])
  })

  it("no registra rutas que ya no existen", () => {
    const routes = new Set(readRoutes())
    const stale = mainScreens
      .map((screen) => screen.route)
      .filter((route) => !routes.has(route))

    expect(
      stale,
      `ERROR: ${stale.join(", ")} está en el registro pero no en ${ROUTE_TREE_FILE}. POR QUÉ: una entrada huérfana hace fallar la prueba de Chromium con una página que no existe. CÓMO: borrá o corregí la entrada en tests/browser/main-screens.ts.`,
    ).toEqual([])
  })
})
