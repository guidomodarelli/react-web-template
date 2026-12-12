import { expect, it } from "vitest"
import { authResponse } from "./auth"

const LOCAL_ORIGIN = "http://localhost:3000"

it("permite consultar una sesión anónima desde el origen local documentado", async () => {
  const response = await authResponse(new Request(LOCAL_ORIGIN + "/api/auth/get-session"), {
    DATABASE_URL: "postgresql://localhost/test",
    BETTER_AUTH_URL: LOCAL_ORIGIN,
    BETTER_AUTH_SECRET: crypto.randomUUID(),
    GOOGLE_CLIENT_ID: "local-test",
    GOOGLE_CLIENT_SECRET: "local-test",
  })
  expect(
    response.status,
    "ERROR: el origen local no responde 200. POR QUÉ: una sesión anónima debe funcionar antes de entrar con Google. CÓMO: validá localhost en src/server/auth.ts y ejecutá bun run test.",
  ).toBe(200)
  expect(
    await response.json(),
    "ERROR: se encontró una sesión sin cookie. POR QUÉ: una visita anónima no tiene permisos. CÓMO: revisá src/server/auth.ts.",
  ).toBeNull()
})
