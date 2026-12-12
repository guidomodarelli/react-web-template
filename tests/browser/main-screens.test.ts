import { globSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { mainScreens, NON_SCREEN_ROUTE_PREFIX } from "./main-screens"

const APP_DIRECTORY = "src/app"

/**
 * Convierte los archivos de página de App Router en rutas públicas sin depender de un build previo.
 * @param pages - Archivos relativos a src/app.
 * @returns Rutas únicas sin carpetas privadas, grupos, slots ni vistas interceptadas.
 */
function screenRoutes(pages: string[]): string[] {
  const routes = new Set<string>()
  for (const page of pages) {
    const segments = page.replaceAll("\\", "/").split("/").slice(0, -1)
    if (
      segments.some(
        (segment) => segment.startsWith("_") || segment.startsWith("(."),
      )
    )
      continue
    const visible = segments.filter(
      (segment) =>
        !segment.startsWith("@") &&
        !(segment.startsWith("(") && segment.endsWith(")")),
    )
    const route = `/${visible.join("/")}`.replaceAll("%5F", "_")
    if (
      route !== NON_SCREEN_ROUTE_PREFIX &&
      !route.startsWith(`${NON_SCREEN_ROUTE_PREFIX}/`)
    )
      routes.add(route)
  }
  return [...routes]
}

const routes = screenRoutes(
  globSync("**/page.{js,jsx,ts,tsx}", { cwd: APP_DIRECTORY }),
)

describe("registro de pantallas principales", () => {
  it("conserva los parámetros y agrupa las vistas de cada ruta pública", () => {
    expect(
      screenRoutes([
        "page.tsx",
        "(tienda)/items/[id]/page.tsx",
        "(tienda)/items/[id]/@precio/page.tsx",
        "_datos/page.jsx",
        "api/page.tsx",
        "@modal/(.)items/[id]/page.tsx",
        "%5Fperfil\\page.tsx",
      ]),
      "ERROR: se identificaron mal las pantallas de App Router. POR QUÉ: el registro debe cubrir cada URL pública una sola vez. CÓMO: revisá screenRoutes en tests/browser/main-screens.test.ts.",
    ).toEqual(["/", "/items/[id]", "/_perfil"])
  })

  it("encuentra páginas públicas en App Router", () => {
    expect(
      routes.length,
      `ERROR: no se encontraron páginas en ${APP_DIRECTORY}. POR QUÉ: sin ellas el control de pantallas registradas no compara nada. CÓMO: agregá una página en src/app o revisá el patrón de archivos en tests/browser/main-screens.test.ts.`,
    ).toBeGreaterThan(0)
  })

  it("tiene una entrada por cada pantalla del router", () => {
    const registered = new Set(mainScreens.map((screen) => screen.route))
    const missing = routes.filter((route) => !registered.has(route))

    expect(
      missing,
      `ERROR: ${missing.join(", ")} no está en el registro de pantallas principales. POR QUÉ: sin entrada nadie comprueba que su protagonista se vea sin scroll, el costo de su tarea frecuente ni los nombres de sus botones de ícono. CÓMO: sumá la ruta a mainScreens en tests/browser/main-screens.ts con su protagonista, su tarea frecuente y su máximo de clics (ver «Lo principal primero» en AGENTS.md).`,
    ).toEqual([])
  })

  it("no registra rutas que ya no existen", () => {
    const stale = mainScreens
      .map((screen) => screen.route)
      .filter((route) => !routes.includes(route))

    expect(
      stale,
      `ERROR: ${stale.join(", ")} está en el registro pero no en ${APP_DIRECTORY}. POR QUÉ: una entrada huérfana hace fallar la prueba de Chromium con una página que no existe. CÓMO: borrá o corregí la entrada en tests/browser/main-screens.ts.`,
    ).toEqual([])
  })
})
