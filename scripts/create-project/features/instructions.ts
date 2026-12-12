import type { ProjectOptions } from "../contract"

/** Documenta solo las integraciones presentes y sus pasos de configuración externos. */
export function featureInstructions({
  features,
  framework,
  target,
  name,
}: ProjectOptions) {
  const sections: string[] = []
  if (features.includes("database")) {
    const environment =
      target === "cloudflare"
        ? "Para el Worker local, copiá también los valores a `.dev.vars`. Usá `wrangler secret put` para cada secreto remoto."
        : "Configurá las mismas variables en Vercel, con valores independientes para cada entorno."
    sections.push(`## Neon y Drizzle

Copiá \`.env.example\` a \`.env\` y completá \`DATABASE_URL\` con una conexión de Neon. ${environment} Nunca subas los secretos al repositorio.

Definí tus tablas en \`src/server/schema.ts\`. Ejecutá \`bun run db:generate\`, revisá y versioná el SQL de \`drizzle/\` y aplicalo con \`bun run db:migrate\` sobre la base elegida. En el servidor, llamá a \`getDatabase()\` desde \`src/server/database.ts\` por solicitud.`)
  }
  if (features.includes("auth")) {
    sections.push(`## Better Auth con Google

El esquema de identidad ya está incluido. Aplicá la migración antes de iniciar sesión. Generá \`BETTER_AUTH_SECRET\` con \`openssl rand -base64 32\` y fijá \`BETTER_AUTH_URL\` al origen exacto. Registrá un cliente OAuth web en Google Cloud con callback \`<origen>/api/auth/callback/google\` y completá \`GOOGLE_CLIENT_ID\` y \`GOOGLE_CLIENT_SECRET\`.

Para probar el origen de ejemplo usá \`bun dev --port 3000\`. Desde un componente cliente importá \`authClient\` de \`@/lib/auth-client\` y llamá a \`authClient.signIn.social({ provider: "google", callbackURL: "/" })\`. La ruta de autenticación responde 503 mientras falten credenciales.`)
  }
  if (features.includes("r2")) {
    const call =
      framework === "next" ? "getStorage()" : "getStorage(env.UPLOADS)"
    sections.push(`## Archivos en R2

El binding \`UPLOADS\` usa almacenamiento local durante el desarrollo. Creá el bucket remoto con \`bun x wrangler r2 bucket create ${name}-uploads\` antes de publicar. Usá \`${call}\` desde \`src/server/storage.ts\` después de validar los permisos sobre el objeto. Para descargar, pedí \`{ as: "stream" }\` y leé el cuerpo una sola vez.`)
  }
  if (features.includes("observability")) {
    sections.push(`## Diagnóstico del navegador

\`src/components/observability.tsx\` informa errores y promesas rechazadas en la consola local sin registrar URL, credenciales ni mensajes de usuario. No envía datos a terceros.`)
  }
  if (features.includes("pwa")) {
    sections.push(`## Aplicación instalable

Probá el build de producción sobre HTTPS o localhost. El manifiesto y el ícono están en \`public/\`. El service worker muestra un aviso sin conexión para navegaciones y no guarda respuestas ni intercepta la API.`)
  }
  return sections.join("\n\n")
}
