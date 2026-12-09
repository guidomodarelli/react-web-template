import type { Page } from "@playwright/test"

const CLICK_COUNTER = "__mainFirstClicks"
const TOOLTIP_TIMEOUT_MS = 2_000
const ICON_ONLY_CANDIDATES =
  'button, a[href], [role="button"], [role="link"], input[type="button"], input[type="submit"]'

type ClickCounter = Record<string, number>

/** Empieza a contar los clics reales de la persona (los que dispara el navegador) antes de abrir la página. */
export async function countClicks(page: Page) {
  await page.addInitScript((counterName) => {
    const counter = globalThis as unknown as ClickCounter
    counter[counterName] = 0
    document.addEventListener(
      "click",
      (event) => {
        if (event.isTrusted)
          counter[counterName] = (counter[counterName] ?? 0) + 1
      },
      true,
    )
  }, CLICK_COUNTER)
}

/**
 * Espera a que React hidrate la página. Antes de eso un clic en un submit lo resuelve el navegador (recarga con
 * los campos en la dirección) y la tarea no se hace: el conteo de clics mediría un recorrido que la persona no ve.
 */
export const waitForHydration = (page: Page) =>
  page.waitForFunction(() =>
    [...document.body.querySelectorAll("*")].some((node) =>
      Object.keys(node).some((key) => key.startsWith("__reactFiber$")),
    ),
  )

export const readClicks = (page: Page) =>
  page.evaluate(
    (counterName) => (globalThis as unknown as ClickCounter)[counterName] ?? 0,
    CLICK_COUNTER,
  )

/**
 * Busca los botones y links sin texto visible de la página y devuelve un problema por cada uno que no tenga
 * nombre accesible o no muestre un tooltip al pasar el mouse y al recibir el foco. Una lista vacía es lo esperado.
 */
export async function findIconOnlyControlProblems(page: Page) {
  const problems: string[] = []
  const candidates = page.locator(ICON_ONLY_CANDIDATES)
  const total = await candidates.count()

  for (let index = 0; index < total; index++) {
    const control = candidates.nth(index)
    if (!(await control.isVisible())) continue
    const hasVisibleText = await control.evaluate(
      (node) => (node as HTMLElement).innerText.trim() !== "",
    )
    if (hasVisibleText) continue

    const snapshot = await control.ariaSnapshot()
    const label = (await control.evaluate((node) => node.outerHTML)).slice(
      0,
      120,
    )
    if (!/^- \w+ "[^"]+"/.test(snapshot)) {
      problems.push(`sin nombre accesible: ${label}`)
      continue
    }

    await control.hover()
    if (!(await showsTooltip(page)))
      problems.push(`sin tooltip al pasar el mouse: ${label}`)
    await page.mouse.move(0, 0)
    await control.focus()
    if (!(await showsTooltip(page)))
      problems.push(`sin tooltip al recibir el foco: ${label}`)
    await control.blur()
  }

  return problems
}

async function showsTooltip(page: Page) {
  const tooltip = page.getByRole("tooltip").first()
  try {
    await tooltip.waitFor({ state: "visible", timeout: TOOLTIP_TIMEOUT_MS })
    return (await tooltip.innerText()).trim() !== ""
  } catch {
    return false
  }
}
