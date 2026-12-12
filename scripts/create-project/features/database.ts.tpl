import { drizzle } from "drizzle-orm/neon-http"
import { neon } from "@neondatabase/serverless"
import { z } from "zod"
import * as schema from "./schema"

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ })

/** Construye el cliente en la solicitud para respetar los secretos de cada entorno. */
export function getDatabase(connection = process.env.DATABASE_URL) {
  const parsed = postgresUrl.safeParse(connection)
  if (!parsed.success) {
    throw new Error("getDatabase: configurá DATABASE_URL con una URL de Neon.")
  }
  return drizzle(neon(parsed.data), { schema })
}
