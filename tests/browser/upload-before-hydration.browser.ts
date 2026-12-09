import { expect, test } from "@playwright/test"

const CLIENT_ENTRY = "**/virtual:tanstack-start-dev-client-entry*"

test("subir antes de que React hidrate no envía el formulario como página nueva y la subida se completa después", async ({
  page,
}) => {
  let releaseClientEntry = () => {}
  const clientEntryHeld = new Promise<void>((resolve) => {
    releaseClientEntry = resolve
  })
  await page.route(CLIENT_ENTRY, async (route) => {
    await clientEntryHeld
    await route.continue()
  })

  await page.goto("/", { waitUntil: "domcontentloaded" })
  await page.getByLabel("Elegí un archivo").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("archivo de prueba"),
  })
  // `force` simula el toque de una persona rápida: el navegador decide si el botón envía algo.
  await page
    .getByRole("button", { name: "Subir archivo" })
    .click({ force: true })

  releaseClientEntry()
  await page.waitForFunction(() =>
    [...document.body.querySelectorAll("*")].some((node) =>
      Object.keys(node).some((key) => key.startsWith("__reactFiber$")),
    ),
  )

  expect(
    new URL(page.url()).search,
    "ERROR: tocar «Subir archivo» antes de la hidratación envió el formulario como navegación nativa (GET a / con el nombre del archivo en la dirección). POR QUÉ: ese envío no sube nada, recarga la página y descarta el archivo elegido sin avisar. CÓMO: mantené el botón deshabilitado hasta que React hidrate en src/components/upload-demo.tsx.",
  ).toBe("")

  await page.getByLabel("Elegí un archivo").setInputFiles({
    name: "nota.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("archivo de prueba"),
  })
  await page.getByRole("button", { name: "Subir archivo" }).click()
  await expect(
    page.getByRole("link", { name: "Descargar archivo" }),
  ).toBeVisible()
})
