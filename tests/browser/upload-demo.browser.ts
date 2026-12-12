import { expect, test, type Locator } from "@playwright/test"

const minimum = {
  helpSize: 14,
  helpLineSpacing: 1.35,
  sectionGap: 24,
  fieldGap: 8,
  pageGutter: 16,
}

const measurements = (element: Locator) =>
  element.evaluate((node) => {
    const styles = getComputedStyle(node)
    const { top, right, bottom, left } = node.getBoundingClientRect()
    return {
      size: Number.parseFloat(styles.fontSize),
      weight: Number.parseFloat(styles.fontWeight),
      lineHeight: Number.parseFloat(styles.lineHeight),
      color: styles.color,
      top,
      right,
      bottom,
      left,
    }
  })

test("distingue el título, la etiqueta y la ayuda del formulario", async ({
  page,
}) => {
  await page.goto("/")

  const title = page.getByRole("heading", { level: 1, name: "Archivos en R2" })
  const label = page.getByText("Elegí un archivo", { exact: true })
  const help = page.getByText("PNG, JPEG, WebP, PDF o texto. Hasta 5 MB.")
  const file = page.getByLabel("Elegí un archivo")
  const [headingStyle, labelStyle, helpStyle, fileStyle] = await Promise.all([
    measurements(title),
    measurements(label),
    measurements(help),
    measurements(file),
  ])
  const viewportWidth = await page.evaluate(() => window.innerWidth)

  expect(
    headingStyle.size,
    "ERROR: el título perdió jerarquía frente a la etiqueta. POR QUÉ: el título identifica la pantalla. CÓMO: revisá la escala tipográfica de src/components/upload-demo.tsx.",
  ).toBeGreaterThan(labelStyle.size)
  expect(
    headingStyle.weight,
    "ERROR: el título no se distingue por peso. POR QUÉ: el peso ayuda a escanear los niveles. CÓMO: diferenciá el peso del título y de la etiqueta en src/components/upload-form.tsx.",
  ).toBeGreaterThan(labelStyle.weight)
  expect(
    labelStyle.size,
    "ERROR: la ayuda tiene el mismo tamaño que la etiqueta o la supera. POR QUÉ: la etiqueta identifica el control. CÓMO: ajustá sus tamaños en src/components/upload-form.tsx.",
  ).toBeGreaterThan(helpStyle.size)
  expect(
    helpStyle.color,
    "ERROR: la ayuda tiene el mismo color que la etiqueta. POR QUÉ: el color distingue texto secundario. CÓMO: revisá el color semántico de la ayuda en src/components/upload-form.tsx.",
  ).not.toBe(labelStyle.color)
  expect(
    helpStyle.size,
    "ERROR: la ayuda visual es demasiado pequeña. POR QUÉ: comunica los límites del archivo. CÓMO: mantené su tamaño en 14 px como mínimo en src/components/upload-form.tsx.",
  ).toBeGreaterThanOrEqual(minimum.helpSize)
  expect(
    helpStyle.lineHeight / helpStyle.size,
    "ERROR: la ayuda no tiene interlineado suficiente. POR QUÉ: en un ancho móvil el texto puede ocupar varias líneas. CÓMO: ajustá el interlineado en src/components/upload-form.tsx.",
  ).toBeGreaterThanOrEqual(minimum.helpLineSpacing)
  expect(
    labelStyle.top - headingStyle.bottom,
    "ERROR: el formulario queda pegado al título. POR QUÉ: el espacio separa el encabezado del formulario. CÓMO: restituí la separación vertical en src/components/upload-demo.tsx.",
  ).toBeGreaterThanOrEqual(minimum.sectionGap)
  expect(
    helpStyle.top - labelStyle.bottom,
    "ERROR: la etiqueta y la ayuda quedaron pegadas o superpuestas. POR QUÉ: ambas deben leerse en orden. CÓMO: revisá el espaciado del formulario en src/components/upload-form.tsx.",
  ).toBeGreaterThanOrEqual(minimum.fieldGap)
  expect(
    fileStyle.left,
    "ERROR: el selector de archivo queda pegado al borde izquierdo. POR QUÉ: el formulario necesita margen también en móvil. CÓMO: revisá el padding horizontal en src/components/upload-demo.tsx.",
  ).toBeGreaterThanOrEqual(minimum.pageGutter)
  expect(
    viewportWidth - fileStyle.right,
    "ERROR: el selector de archivo queda pegado al borde derecho o se desborda. POR QUÉ: el formulario debe caber sin scroll horizontal. CÓMO: revisá su ancho y el padding en src/components/upload-form.tsx.",
  ).toBeGreaterThanOrEqual(minimum.pageGutter)
})
