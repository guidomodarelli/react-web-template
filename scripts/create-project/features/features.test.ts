import { parseEnv } from "node:util"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { normalizeOptions, type ProjectOptions } from "../contract"
import { featurePreset } from "./index"
import { MANIFEST_URL } from "./pwa"

const project: ProjectOptions = {
  name: "proyecto-de-prueba",
  framework: "tanstack",
  target: "cloudflare",
  features: [],
}

const manifestSchema = z.object({
  name: z.string(),
  short_name: z.string().min(1),
  start_url: z.literal("/"),
  display: z.literal("standalone"),
  icons: z.array(z.object({ src: z.string(), sizes: z.string() })).nonempty(),
})

describe("configuración de las integraciones opcionales", () => {
  it("el manifiesto usa el nombre del proyecto y publica su ícono escalable", () => {
    const { files } = featurePreset({ ...project, features: ["pwa"] })
    const manifest = manifestSchema.parse(
      JSON.parse(files["public" + MANIFEST_URL]),
    )
    expect(manifest.name).toBe(project.name)
    expect(manifest.icons[0].sizes).toBe("any")
    expect(files["public" + manifest.icons[0].src]).toBeTruthy()
  })

  it("Neon sin autenticación solo pide la conexión a la base", () => {
    const { files } = featurePreset({ ...project, features: ["database"] })
    expect(parseEnv(files[".env.example"])).toEqual({ DATABASE_URL: "" })
  })

  it("el ejemplo de Google no incorpora secretos del entorno del generador", () => {
    const { files } = featurePreset(
      normalizeOptions({ ...project, features: ["auth"] }),
    )
    expect(parseEnv(files[".env.example"])).toEqual({
      DATABASE_URL: "",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    })
  })
})
