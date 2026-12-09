import type { Page } from "@playwright/test"

/**
 * Registro de las pantallas principales de la aplicación para las verificaciones de «Lo principal primero»
 * (AGENTS.md). Cada pantalla con ruta propia tiene una entrada: `main-screens.test.ts` falla si una ruta de
 * `src/routeTree.gen.ts` no figura acá, y `main-first.browser.ts` recorre cada entrada en Chromium.
 */
export interface MainScreen {
  /** Ruta tal como figura en `src/routeTree.gen.ts`, con sus parámetros (`/items/$id`). */
  route: string
  /** Dirección concreta que se abre en la prueba. Lleva los datos de prueba de la ruta (`/items/demo-1`). */
  url: string
  /** Lo que la persona viene a ver o a hacer, buscado por rol y nombre accesible. */
  protagonist: { role: Parameters<Page["getByRole"]>[0]; name: string }
  /** La tarea más frecuente de la pantalla, medida en clics. */
  frequentTask: {
    description: string
    /** Clics que cuesta hoy. Bajalo si el flujo mejora; subirlo exige justificarlo en el PR. */
    maxClicks: number
    /** Hace la tarea de punta a punta y termina cuando el resultado ya es visible. */
    run: (page: Page) => Promise<void>
  }
}

export const mainScreens: readonly MainScreen[] = [
  {
    route: "/",
    url: "/",
    protagonist: { role: "button", name: "Subir archivo" },
    frequentTask: {
      description: "subir un archivo y llegar a su descarga",
      // Elegir el archivo no es un clic (lo hace el sistema); queda el clic en «Subir archivo».
      maxClicks: 1,
      run: async (page) => {
        await page.getByLabel("Elegí un archivo").setInputFiles({
          name: "nota.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("archivo de prueba"),
        })
        await page.getByRole("button", { name: "Subir archivo" }).click()
        await page
          .getByRole("link", { name: "Descargar archivo" })
          .waitFor({ state: "visible" })
      },
    },
  },
]

/** Viewports en los que lo principal tiene que verse sin scroll: escritorio y celular. */
export const mainFirstViewports = [
  { name: "escritorio", width: 1440, height: 900 },
  { name: "celular", width: 390, height: 844 },
] as const

/** Las rutas de API no son pantallas: no necesitan entrada en el registro. */
export const NON_SCREEN_ROUTE_PREFIX = "/api"
