import { expect, test } from "@playwright/test"
import { basename } from "node:path"

test.beforeAll(() => {
  if (!process.env.APP_DIRECTORY)
    throw new Error(
      "ERROR: falta APP_DIRECTORY. POR QUÉ: Playwright necesita el build del proyecto generado. CÓMO: configurá APP_DIRECTORY, APP_FRAMEWORK y APP_TARGET como en .github/workflows/ci.yml.",
    )
})

test("la portada instalada tiene título, idioma y contenido visible sin desborde", async ({
  page,
}) => {
  const name = basename(process.env.APP_DIRECTORY ?? "")
  await page.goto("/")
  await expect(
    page,
    "ERROR: falta el título de la app. POR QUÉ: identifica la pestaña. CÓMO: revisá los metadatos en scripts/create-project/frameworks.",
  ).toHaveTitle(name)
  await expect(
    page.locator("html"),
    "ERROR: falta el idioma español. POR QUÉ: los lectores de pantalla necesitan el idioma. CÓMO: revisá el documento de scripts/create-project/frameworks.",
  ).toHaveAttribute("lang", "es")
  await expect(
    page.getByRole("heading", { level: 1, name }),
    "ERROR: el título de la portada no entra completo. POR QUÉ: debe verse sin scroll. CÓMO: revisá Home en scripts/create-project/base.ts.",
  ).toBeInViewport({ ratio: 1 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "ERROR: hay scroll horizontal en la portada. POR QUÉ: el contenido se recorta en móvil. CÓMO: revisá el ancho de Home en scripts/create-project/base.ts.",
  ).toBe(true)
})

test("la API de autenticación se mantiene cerrada sin credenciales", async ({
  request,
}) => {
  const response = await request.get("/api/auth/get-session")
  expect(
    response.status(),
    "ERROR: la ruta de autenticación sin configurar no devuelve 503. POR QUÉ: el proyecto nuevo debe arrancar sin credenciales. CÓMO: revisá scripts/create-project/features/auth.ts.tpl.",
  ).toBe(503)
})
