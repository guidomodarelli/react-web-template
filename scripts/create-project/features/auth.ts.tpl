import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { betterAuth } from "better-auth"
import { z } from "zod"
import { getDatabase } from "./database"

const MIN_SECRET_LENGTH = 32
const authEnvironment = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  BETTER_AUTH_SECRET: z.string().min(MIN_SECRET_LENGTH),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
})

/** Nunca deduce el origen del callback de los headers de una solicitud. */
export function authResponse(request: Request, variables: unknown) {
  const config = authEnvironment.safeParse(variables)
  if (!config.success) {
    console.error("handleAuth: configuración inválida", {
      fields: config.error.issues.map((issue) => issue.path.join(".")),
    })
    return new Response("Inicio de sesión no disponible.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    })
  }
  const environment = config.data
  const auth = betterAuth({
    baseURL: environment.BETTER_AUTH_URL,
    secret: environment.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDatabase(environment.DATABASE_URL), { provider: "pg" }),
    socialProviders: {
      google: {
        clientId: environment.GOOGLE_CLIENT_ID,
        clientSecret: environment.GOOGLE_CLIENT_SECRET,
      },
    },
  })
  return auth.handler(request)
}

/** Los frameworks entregan su propio contexto como segundo argumento. */
export function handleAuth(request: Request) {
  return authResponse(request, process.env)
}
