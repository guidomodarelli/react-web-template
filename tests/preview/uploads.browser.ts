import { expect, test } from "@playwright/test"
import { getPlatformProxy } from "wrangler"

test("el Worker compilado muestra el aviso sin el formulario de desarrollo", async ({
  page,
}) => {
  await page.goto("/")
  await expect(
    page.getByText("El ejemplo de subida está disponible en desarrollo local."),
    "ERROR: falta el aviso de desarrollo local. POR QUÉ: el Worker publicado no ofrece la demo. CÓMO: revisá la condición de entorno de src/components/upload-demo.tsx y repetí bun run build.",
  ).toBeVisible()
  await expect(
    page.locator("form"),
    "ERROR: el Worker ofrece el formulario de subida. POR QUÉ: la demo solo se permite en desarrollo. CÓMO: revisá el render de src/components/upload-demo.tsx y repetí bun run build.",
  ).toHaveCount(0)
})

test("el Worker compilado bloquea la subida de la demo", async ({
  request,
}) => {
  const upload = await request.post("/api/uploads", {
    multipart: {
      file: {
        name: "nota.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("archivo de prueba"),
      },
    },
  })
  expect(
    upload.status(),
    "ERROR: POST /api/uploads no devuelve 404. POR QUÉ: la demo no puede aceptar escrituras en producción. CÓMO: revisá la condición de entorno de src/app/api/uploads/route.ts.",
  ).toBe(404)
})

test("el Worker compilado bloquea la descarga de un objeto existente en R2", async ({
  request,
}) => {
  // Wrangler comparte el estado local con la vista previa. Un UUID sin objeto también daría 404 en desarrollo.
  const platform = await getPlatformProxy<CloudflareEnv>({
    remoteBindings: false,
  })
  try {
    const id = crypto.randomUUID()
    await platform.env.UPLOADS.put(id, "archivo de prueba", {
      httpMetadata: { contentType: "text/plain" },
    })
    try {
      const download = await request.get(`/api/uploads/${id}`)
      expect(
        download.status(),
        "ERROR: GET /api/uploads/[id] no devuelve 404. POR QUÉ: la demo no puede exponer archivos en producción. CÓMO: revisá la condición de entorno de src/app/api/uploads/[id]/route.ts.",
      ).toBe(404)
    } finally {
      await platform.env.UPLOADS.delete(id)
    }
  } finally {
    await platform.dispose()
  }
})
