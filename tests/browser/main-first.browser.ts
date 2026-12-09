import { expect, test } from "@playwright/test"
import {
  countClicks,
  findIconOnlyControlProblems,
  readClicks,
  waitForHydration,
} from "./main-first-checks"
import { mainFirstViewports, mainScreens } from "./main-screens"

const REGISTRY = "tests/browser/main-screens.ts"

for (const screen of mainScreens) {
  test.describe(`pantalla ${screen.route}`, () => {
    for (const viewport of mainFirstViewports) {
      test(`muestra el protagonista sin scroll en ${viewport.name}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport)
        await page.goto(screen.url)

        const protagonist = page.getByRole(screen.protagonist.role, {
          name: screen.protagonist.name,
        })
        await expect(
          protagonist,
          `ERROR: en ${screen.route} el protagonista («${screen.protagonist.name}», ${screen.protagonist.role}) no se ve completo sin scroll a ${viewport.width}x${viewport.height}. POR QUÉ: la pantalla existe para esa tarea y la persona no debería buscarla ni bajar. CÓMO: subí el protagonista y mové lo complementario a un panel, una hoja o un plegable que no lo empuje; si cambió el protagonista, corregí la entrada en ${REGISTRY}.`,
        ).toBeInViewport({ ratio: 1 })
      })

      test(`la tarea frecuente (${screen.frequentTask.description}) no pasa de ${screen.frequentTask.maxClicks} clics en ${viewport.name}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport)
        await countClicks(page)
        await page.goto(screen.url)
        await waitForHydration(page)
        await screen.frequentTask.run(page)

        expect(
          await readClicks(page),
          `ERROR: en ${screen.route} la tarea «${screen.frequentTask.description}» necesita más de ${screen.frequentTask.maxClicks} clics a ${viewport.width}x${viewport.height}. POR QUÉ: la tarea más frecuente tiene que bajar de costo o al menos no subir. CÓMO: sacá pasos intermedios o abrí directo lo que la persona usó por última vez; si el aumento es deliberado, subí maxClicks en ${REGISTRY} y justificalo en el PR.`,
        ).toBeLessThanOrEqual(screen.frequentTask.maxClicks)
      })

      test(`los controles de solo ícono tienen nombre accesible y tooltip en ${viewport.name}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport)
        await page.goto(screen.url)
        const problems = await findIconOnlyControlProblems(page)

        expect(
          problems,
          `ERROR: en ${screen.route} a ${viewport.width}x${viewport.height} hay controles de solo ícono sin nombre accesible o sin tooltip: ${problems.join("; ")}. POR QUÉ: sin texto visible, el ícono es lo único que dice qué hace el botón, para el mouse, el teclado y los lectores de pantalla. CÓMO: usá el botón de ícono compartido de src/components/ui con su nombre accesible y su tooltip.`,
        ).toEqual([])
      })
    }
  })
}
