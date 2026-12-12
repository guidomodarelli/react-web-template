import { expect, test } from "@playwright/test"

const CLIENT_SCRIPTS = /\.js(?:\?|$)/u

test("subir antes de que React hidrate no envía el formulario como página nueva y la subida se completa después", async ({
  page,
}) => {
  let releaseClientEntry = () => {}
  const clientEntryHeld = new Promise<void>((resolve) => {
    releaseClientEntry = resolve
  })
  await page.route(CLIENT_SCRIPTS, async (route) => {
    await clientEntryHeld
    await route.continue()
  })

  await page.goto("/", { waitUntil: "commit" })
  const submit = page.getByRole("button", { name: "Subir archivo" })
  await expect(
    submit,
    "ERROR: el formulario está habilitado antes de hidratar. POR QUÉ: una pulsación puede recargar la página. CÓMO: mantené deshabilitado el botón de src/components/upload-form.tsx hasta la hidratación.",
  ).toBeDisabled()
  await page.getByLabel("Elegí un archivo").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("archivo de prueba"),
  })
  // `force` simula el toque de una persona rápida: el navegador decide si el botón envía algo.
  await submit.click({ force: true })

  releaseClientEntry()
  await expect(
    submit,
    "ERROR: el formulario sigue deshabilitado tras cargar el cliente. POR QUÉ: impide subir archivos. CÓMO: revisá la hidratación de src/components/upload-form.tsx.",
  ).toBeEnabled()

  expect(
    new URL(page.url()).search,
    "ERROR: tocar «Subir archivo» antes de la hidratación envió el formulario como navegación nativa (GET a / con el nombre del archivo en la dirección). POR QUÉ: ese envío no sube nada, recarga la página y descarta el archivo elegido sin avisar. CÓMO: mantené el botón deshabilitado hasta que React hidrate en src/components/upload-form.tsx.",
  ).toBe("")

  await submit.click()
  const link = page.getByRole("link", { name: "Descargar archivo" })
  await expect(link).toBeVisible()
  const download = await page.request.get(
    await link.evaluate((element: HTMLAnchorElement) => element.href),
  )
  expect(
    download.status(),
    "ERROR: la descarga desde la demo no devuelve 200. POR QUÉ: mostrar el enlace no garantiza que el archivo esté disponible. CÓMO: revisá GET en src/app/api/uploads/[id]/route.ts.",
  ).toBe(200)
  expect(
    await download.text(),
    "ERROR: la descarga no conserva el contenido del archivo. POR QUÉ: el enlace debe recuperar el archivo elegido antes de hidratar. CÓMO: revisá la lectura de R2 en src/app/api/uploads/[id]/route.ts.",
  ).toBe("archivo de prueba")
})
