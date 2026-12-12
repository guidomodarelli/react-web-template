import { readFileSync } from "node:fs"
import { dependencies } from "../../../package.json"
import type { Feature, Preset, ProjectOptions } from "../contract"
import { pwaPreset } from "./pwa"
import { template } from "./template"

export { featureInstructions } from "./instructions"

const AUTH_VERSION = "1.7.30"
const DATABASE_VARIABLES = "DATABASE_URL=\n"
const AUTH_VARIABLES = `BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
`

function databasePreset({ features }: ProjectOptions): Preset {
  const auth = features.includes("auth")
  return {
    files: {
      ".env.example": DATABASE_VARIABLES + (auth ? AUTH_VARIABLES : ""),
      "drizzle.config.ts": template("drizzle.config.ts"),
      "src/server/database.ts": template("database.ts"),
      "src/server/schema.ts": auth
        ? template("auth-schema.ts")
        : "// Exportá acá las tablas de Drizzle de tu aplicación.\nexport {}\n",
    },
    dependencies: {
      "@neondatabase/serverless": "1.2.2",
      "drizzle-orm": "0.45.4",
    },
    devDependencies: { "drizzle-kit": "0.31.11" },
    scripts: {
      "db:generate": "drizzle-kit generate",
      "db:migrate": "drizzle-kit migrate",
    },
  }
}

function authPreset({ framework }: ProjectOptions): Preset {
  const route: Record<string, string> =
    framework === "next"
      ? {
          "src/app/api/auth/[...all]/route.ts":
            'export { handleAuth as GET, handleAuth as POST } from "@/server/auth"\n',
        }
      : { "src/routes/api/auth/$.ts": template("auth-route.ts") }
  return {
    files: {
      ...route,
      "src/server/auth.ts": template("auth.ts"),
      "src/server/auth.test.ts": template("auth.test.ts"),
      "src/lib/auth-client.ts":
        'import { createAuthClient } from "better-auth/react"\n\nexport const authClient = createAuthClient()\n',
    },
    dependencies: {
      "better-auth": AUTH_VERSION,
      "@better-auth/drizzle-adapter": AUTH_VERSION,
    },
  }
}

function storagePreset({ framework }: ProjectOptions): Preset {
  const storage =
    framework === "next"
      ? readFileSync(
          new URL("../../../src/server/storage.ts", import.meta.url),
          "utf8",
        )
      : `import { Files } from "files-sdk"
import { r2 } from "files-sdk/r2"

/** Recibí el binding del Worker dentro de la solicitud actual. */
export function getStorage(binding: R2Bucket) {
  return new Files({ adapter: r2({ binding }) })
}
`
  return {
    files: { "src/server/storage.ts": storage },
    dependencies: { "files-sdk": dependencies["files-sdk"] },
  }
}

const presets: Record<Feature, (options: ProjectOptions) => Preset> = {
  database: databasePreset,
  auth: authPreset,
  r2: storagePreset,
  pwa: pwaPreset,
  observability: () => ({
    files: {
      "src/components/observability.tsx": template("observability.tsx"),
    },
  }),
}

/** Solo lee las plantillas seleccionadas. Las opciones ya incluyen las dependencias entre módulos. */
export function featurePreset(options: ProjectOptions): Preset {
  const result = {
    files: {},
    dependencies: {},
    devDependencies: {},
    scripts: {},
  }
  for (const feature of options.features) {
    const preset = presets[feature](options)
    Object.assign(result.files, preset.files)
    Object.assign(result.dependencies, preset.dependencies)
    Object.assign(result.devDependencies, preset.devDependencies)
    Object.assign(result.scripts, preset.scripts)
  }
  return result
}
