import type { Page } from "@playwright/test"

const CLICK_COUNTER = "__mainFirstClicks"
const TOOLTIP_TIMEOUT_MS = 2_000
const ICON_ONLY_CANDIDATES =
  'button, a[href], [role="button"], [role="link"], input[type="button"], input[type="submit"]'

const clicksByPage = new WeakMap<Page, { count: number }>()

/**
 * Empieza a contar los clics reales de la persona (los que dispara el navegador) antes de abrir la página. La
 * cuenta vive en el proceso del test, no en el documento: un link o un formulario que recarga la página no la
 * vuelve a cero, y se mide la tarea completa.
 */
export async function countClicks(page: Page) {
  const clicks = { count: 0 }
  clicksByPage.set(page, clicks)
  await page.exposeFunction(CLICK_COUNTER, () => {
    clicks.count++
  })
  await page.addInitScript((counterName) => {
    document.addEventListener(
      "click",
      (event) => {
        if (event.isTrusted)
          (globalThis as unknown as Partial<Record<string, () => void>>)[
            counterName
          ]?.()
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

export const readClicks = (page: Page) => clicksByPage.get(page)?.count ?? 0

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
    const hasVisibleText = await control.evaluate(hasRenderedText)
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
    if (!(await tooltipCloses(page)))
      problems.push(`el tooltip no se cierra al sacar el mouse: ${label}`)
    await control.focus()
    if (!(await showsTooltip(page)))
      problems.push(`sin tooltip al recibir el foco: ${label}`)
    await control.blur()
  }

  return problems
}

/**
 * Si el control muestra texto a la vista. Un texto solo para lectores de pantalla (`sr-only`: recortado a 1px o con
 * `clip`) cuenta para el nombre accesible pero no se ve, así que el control sigue siendo de solo ícono.
 */
function hasRenderedText(control: Element) {
  const isVisuallyHidden = (element: Element | null): boolean => {
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      const clipped =
        style.getPropertyValue("clip").startsWith("rect(0") ||
        style.clipPath === "inset(50%)" ||
        (style.overflow === "hidden" && (box.width <= 1 || box.height <= 1))
      if (
        clipped ||
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      )
        return true
      if (node === control) return false
    }
    return false
  }
  const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (text.textContent?.trim() && !isVisuallyHidden(text.parentElement))
      return true
  }
  return false
}

/** Espera a que se cierre el tooltip abierto, así el del foco no se confunde con el que dejó el mouse. */
async function tooltipCloses(page: Page) {
  try {
    await page
      .getByRole("tooltip")
      .first()
      .waitFor({ state: "hidden", timeout: TOOLTIP_TIMEOUT_MS })
    return true
  } catch {
    return false
  }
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
