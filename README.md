# React Web Template

Starter reutilizable con TanStack Start, Cloudflare Workers, R2, Files SDK y ReUI.

## Inicio

1. En GitHub elegí **Use this template**. Cloná el repositorio nuevo.
2. Instalá Node.js 22.15 o posterior y la versión de Bun indicada en `.bun-version`. Esa versión incluye `bun check`, `bun lint` y `bun fmt`.
3. Ejecutá `bun install --frozen-lockfile` y `bun dev`. Abrí la URL que indique Vite.
4. Subí una imagen o un archivo de texto. La aplicación usa R2 local y permite descargar el mismo archivo.

El demo de archivos solo se habilita en desarrollo. Para exponer un flujo de archivos en producción, integrá el módulo de almacenamiento con la autenticación y los permisos de tu aplicación. El binding R2 opera sin claves S3. Para subir directamente desde el navegador con URLs firmadas, consultá el [modo híbrido de Files SDK](https://files-sdk.dev/docs/adapters/r2).

## Entorno local con Portless

Con Node.js 24 o posterior, ejecutá `bun run dev:local` y abrí la URL que imprima Portless. El nombre sale de `package.json`. Cambialo al generar el proyecto para distinguir tus apps locales. `bun dev` arranca Vite directamente y es la opción para probar el callback local de Google en un puerto fijo. [Configuración de Portless](https://portless.sh/configuration)

## Cloudflare

El entorno principal apunta al R2 simulado en desarrollo. En `wrangler.jsonc`, reemplazá los nombres de ejemplo de cada Worker y configurá un bucket distinto para `env.staging` y `env.production`. El binding `UPLOADS` se declara en cada entorno. Ejecutá `bunx wrangler login` y `bunx wrangler r2 bucket create <nombre>` para crear los buckets de tu proyecto.

Elegí el destino con el comando correspondiente. Cada comando fija el entorno para la validación y para el build.

```sh
bun run deploy:staging
bun run deploy:production
```

`setup:check` valida la configuración local y regenera los tipos con Wrangler. `deploy` ejecuta esa validación antes del build. Agregá `--dry-run` a cualquiera de los comandos de despliegue para compilar y verificar el paquete sin publicarlo. La verificación local no comprueba la existencia de buckets remotos. El build y CI funcionan sin iniciar sesión en Cloudflare. [Entornos del plugin de Cloudflare](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/)

## Arquitectura, datos y cuentas

Usá la [guía de arquitectura hexagonal y aislamiento](docs/architecture.md) para decidir cómo separar datos por empresa o por usuario y cómo persistirlos con Drizzle y Neon. Si el proyecto tiene cuentas, aplicá la [receta de Better Auth con Google](docs/better-auth.md), que incluye la configuración de Google Cloud y el registro local de usuarios de prueba.

## Hooks y datos locales

`bun install` habilita el hook `pre-push` de `.githooks` con `git config core.hooksPath`, sin dependencias. Antes de subir, el hook exige un checkout limpio y corre `bun run check:pre-push`: revisa el tamaño de `.data` y ejecuta `bun check`, `bun lint --type-aware` y `bun run test`. Definí `GIT_HOOKS=0` al instalar para no habilitarlo.

Guardá los datos locales de desarrollo en `.data/dev` y los temporales en `.data/tmp/<tarea>`. `bun run data:clean` lista las compilaciones, cachés y temporales sin uso con su tamaño y antigüedad, y los borra si confirmás (`-- --yes` borra sin preguntar y `-- --json` devuelve un informe). Nunca toca lo persistente ni lo que tenga un proceso activo. El pre-push falla si lo no persistente supera `DATA_LIMIT_MB` (150 MB por defecto; `0` desactiva el límite).

## Ramas de prueba en Neon

Para probar migraciones en una rama de Neon, completá `NEON_API_KEY` y `NEON_PROJECT_ID` en `.env.local`. `bun run db:branch:create <motivo>` crea `agent-<fecha>-<hora>-<motivo>` con vencimiento (`--ttl 4h` por defecto) y la registra en `.data/neon-test-branches.json`. `bun run db:branch:register <id>` registra una rama creada por otra vía. `bun run db:branch:check` falla mientras quede alguna rama de prueba, y con `--delete --yes` la borra (las hijas antes que sus padres) y espera a que Neon confirme el borrado antes de quitarla del registro. El registro admite ramas de varios proyectos y se escribe con un bloqueo entre procesos. Nunca borra la rama principal ni ramas protegidas o sin el prefijo `agent-`. [API de ramas de Neon](https://api-docs.neon.tech/reference/listprojectbranches)

## ReUI y bloques Pro

`components.json` configura el registro `@reui` con Base Nova. Para instalar bloques Pro, copiá `.env.example` a `.env.local` y completá `REUI_LICENSE_KEY` con la clave de tu cuenta. Ejecutá `bun run shadcn add @reui/<bloque>`. El registro admite componentes gratuitos con la misma configuración. Si el CLI genera imports de `cn`, reemplazalos por `cnfast` de `@/lib/utils`. La clave se usa al instalar bloques y queda fuera de Git y del build. [Registro de ReUI](https://reui.io/docs/registry)

## Skills

Instalá las skills en el agente que uses. La selección y los criterios de uso están en [AGENTS.md](AGENTS.md).

```sh
npx skills add GoogleChrome/modern-web-guidance
npx skills add pbakaus/impeccable --skill impeccable
```

Para **Better Interfaces**, consultá [aifroui.dev/skills](https://aifroui.dev/skills) para el origen y la instalación.

## Comandos

| Comando                          | Uso                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `bun dev`                        | Servidor local en el runtime Workers                                                   |
| `bun run build`                  | Build de cliente y servidor                                                            |
| `bun run preview`                | Previsualizar el build de producción                                                   |
| `bun check`                      | Verificar tipos                                                                        |
| `bun lint --type-aware`          | Bun con el preset de @golfo/lint                                                       |
| `bun run check:review-findings`  | Verificar los hallazgos de revisión promovidos ([registro](docs/review-findings.json)) |
| `bun run report:review-findings` | Comparar la frecuencia de cada hallazgo antes y después de promoverlo                  |
| `bun format`                     | Aplicar formato con Bun                                                                |
| `bun fmt --check`                | Verificar formato                                                                      |
| `bun run test`                   | Ejecutar Vitest                                                                        |
| `bun run data:clean`             | Limpiar datos descartables de `.data`                                                  |
| `bun run db:branch:check`        | Verificar ramas de prueba de Neon                                                      |

Para proyectos con releases versionados, consultá [@golfo/rp](https://github.com/guidomodarelli/golfo-rp) y elegí la configuración de release según el despliegue del proyecto.
