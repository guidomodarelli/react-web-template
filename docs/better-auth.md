# Receta de Better Auth con Google

Activá esta receta cuando el proyecto tenga cuentas. El inicio de sesión estándar es **Continuar con Google**. La aplicación base arranca antes de configurar cuentas.

## 1. Crear el cliente OAuth en Google Cloud

1. Creá o elegí un proyecto de Google Cloud de tu organización.
2. En **Google Auth Platform**, configurá **Branding** y **Audience**. Elegí audiencia interna si el producto está limitado a tu Workspace o externa si admite otras cuentas. Para una app externa en modo Testing, agregá las cuentas de prueba que deban entrar.
3. En **Clients**, creá un OAuth client ID de tipo **Web application**. Registrá el callback exacto para la URL pública de cada entorno:

   | Entorno          | URI de redirección de ejemplo                          |
   | ---------------- | ------------------------------------------------------ |
   | Local con Google | `http://localhost:3000/api/auth/callback/google`       |
   | Staging          | `https://staging.example.com/api/auth/callback/google` |
   | Producción       | `https://app.example.com/api/auth/callback/google`     |

4. Usá clientes separados para producción y desarrollo. Configurá `BETTER_AUTH_URL` con el origen exacto de cada entorno y completá los requisitos de publicación de Google que correspondan a tu audiencia y scopes. Para Google local, arrancá con `bun dev --port 3000` y usá la URL `localhost` registrada. Portless queda disponible para el flujo local con email y contraseña.

[Proveedor Google de Better Auth](https://better-auth.com/docs/authentication/google) · [Reglas OAuth de Google](https://developers.google.com/identity/protocols/oauth2/web-server)

## 2. Conectar Better Auth a Neon mediante Drizzle

```sh
bun add --exact better-auth @better-auth/drizzle-adapter drizzle-orm @neondatabase/serverless
bun add --exact -d drizzle-kit
```

Guardá `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` como variables del servidor. En desarrollo, copiá `.dev.vars.auth.example` a `.dev.vars` y completá los valores. En Workers, usá secretos de Wrangler para las credenciales y `vars` para `BETTER_AUTH_URL` y `APP_ENV` (staging o production). Fijá el origen en la configuración y usá un secreto de Better Auth independiente para cada entorno.

En el adaptador de persistencia, construí la instancia Drizzle con el esquema de identidad y las tablas de la aplicación. Esta configuración muestra la composición de Better Auth. Validá `config` desde el entorno de Workers en el punto de entrada del servidor.

```ts
import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { betterAuth } from "better-auth"
import { organization } from "better-auth/plugins"

export function createAuth(
  db: Parameters<typeof drizzleAdapter>[0],
  config: {
    baseURL: string
    secret: string
    google?: { clientId: string; clientSecret: string }
    tenantMode: "organization" | "personal"
    environment: "local" | "staging" | "production"
    localCredentialsEnabled?: string
  },
) {
  const localCredentials =
    process.env.NODE_ENV === "development" &&
    config.environment === "local" &&
    config.localCredentialsEnabled === "true"
  if (!config.google && !localCredentials) {
    throw new Error(
      "Google OAuth credentials are required for this environment",
    )
  }

  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    database: drizzleAdapter(db, { provider: "pg" }),
    socialProviders: config.google ? { google: config.google } : {},
    emailAndPassword: { enabled: localCredentials },
    plugins: config.tenantMode === "organization" ? [organization()] : [],
  })
}
```

Generá el esquema de Better Auth con `bunx auth generate --config <archivo-de-configuracion>`. Revisá e incorporá las tablas generadas al esquema de Drizzle que usa el adaptador. Configurá Drizzle Kit para leer ese esquema y conectarse al Neon del entorno de destino. Ejecutá `bunx drizzle-kit generate`, versioná la migración y aplicala con `bunx drizzle-kit migrate`. El archivo para el CLI debe poder cargar su configuración fuera de Workers. Pasale credenciales del entorno de desarrollo al generar el esquema.

Montá `auth.handler(request)` para `GET` y `POST` en `src/app/api/auth/[...all]/route.ts`. Creá la instancia de autenticación por solicitud para usar los bindings del Worker. En el cliente, usá `createAuthClient` de `better-auth/react` y llamá a `authClient.signIn.social({ provider: "google", callbackURL: "/" })`. Con Organization, agregá `organizationClient()` desde `better-auth/client/plugins` y verificá membresía y permisos desde el servidor antes de operar sobre datos.

[Adaptador Drizzle](https://better-auth.com/docs/adapters/drizzle) · [Better Auth con Next.js](https://better-auth.com/docs/integrations/next)

## 3. Crear usuarios de prueba localmente

Usá una rama de Neon de desarrollo y configurá `LOCAL_CREDENTIALS_ENABLED=true` en `.dev.vars`. Pasá ese valor a `localCredentialsEnabled` y `APP_ENV` a `environment`. Mantené las dos condiciones del servidor, `process.env.NODE_ENV === "development"` y `environment === "local"`. Con Portless, usá en `BETTER_AUTH_URL` el origen que imprime `bun run dev:local`.

Mostrá un formulario de prueba únicamente en ese modo. Creá usuarios con `authClient.signUp.email({ name, email, password })` e iniciá sesión con `authClient.signIn.email({ email, password })`. Usá cuentas y contraseñas ficticias en pruebas y fixtures. En staging y producción, el build desactiva tanto el alta como el inicio de sesión por contraseña aunque aparezca la variable local. Para probar solo email y contraseña, dejá vacías las credenciales OAuth de desarrollo y omití `config.google` al componer el adaptador. El proveedor Google es obligatorio en despliegues con cuentas.

[Email y contraseña en Better Auth](https://better-auth.com/docs/authentication/email-password)

## 4. Convertir el demo de archivos en una feature privada

- Al subir, resolvé actor y alcance, validá el archivo y creá un identificador opaco. Insertá los metadatos en Neon con propietario o tenant y guardá el objeto en R2 con la clave que generó el servidor. Si falla una de las dos escrituras, asegurá una compensación o un estado pendiente que se pueda reintentar.
- Para ver, descargar o borrar, consultá el registro con el alcance autorizado y usá la clave obtenida de Neon. Un ID de archivo enviado por el navegador identifica un recurso; el contexto autorizado determina si el actor puede acceder.
- Probá alta y login locales, callback de Google, revocación de membresía y acceso cruzado. Verificá que las rutas de contraseña estén desactivadas en el build de producción.

[Arquitectura y aislamiento](architecture.md)
