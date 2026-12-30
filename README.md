# React Web Template

Creá una aplicación independiente con **TanStack Start** (predeterminado) o **Next.js 16.5**. El asistente te deja elegir entre Cloudflare Workers y Vercel. Ambos frameworks incluyen TypeScript, React Compiler (Oxc nativo en TanStack Start y la integración de Next.js en App Router), Tailwind, ReUI sobre UI SDK de Vercel, pruebas de componentes, controles de arquitectura y CI.

## Crear un proyecto

Cloná este repositorio, instalá el Bun de `.bun-version` y una versión de Node compatible con `package.json`. Desde la raíz ejecutá lo siguiente.

```sh
bun install --frozen-lockfile
bun run init:app
```

Elegí con las flechas y Enter. En la lista de módulos, marcá con Espacio y confirmá con Enter. El asistente sugiere el directorio padre (`..`) para que la aplicación quede al lado de la plantilla. Antes de crearla muestra el plan. Ctrl+C cancela. Nunca sobrescribe una carpeta existente.

### Desde la línea de comandos

```sh
# TanStack Start en Cloudflare, sin módulos opcionales
bun run init:app --name mi-proyecto --output-dir ..
cd ../mi-proyecto
bun install
bun dev
```

```sh
# Desde la plantilla, simulá Next.js en Vercel sin escribir archivos
bun run init:app --name tienda --output-dir .. --framework next --target vercel --features auth,pwa --dry-run --json
```

Con `--name` se aplican los valores predeterminados a las opciones omitidas. Con flags, `--output-dir` usa el directorio actual si lo omitís. Usá `--no-input` en automatizaciones, `--json` para obtener el resultado en stdout y `--help` para ver el contrato completo. El generador escribe archivos locales. Instalá las dependencias en el proyecto nuevo y versioná su `bun.lock` antes de activar CI.

| Opción          | Qué incorpora                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `auth`          | Better Auth con Google, ruta de servidor, cliente y esquema. Incluye `database`.                     |
| `database`      | Drizzle ORM con Neon Postgres y comandos para generar y aplicar migraciones.                         |
| `r2`            | Files SDK y el binding privado `UPLOADS` de Cloudflare.                                              |
| `observability` | Errores de ejecución y promesas rechazadas en la consola del navegador, sin enviar datos a terceros. |
| `pwa`           | Manifiesto, ícono y aviso sin conexión. El service worker se registra en producción.                 |

El README de cada proyecto detalla las credenciales y los servicios que necesitás configurar. El asistente no publica ni crea recursos remotos.

## Trabajar con la demo de este repositorio

El botón **Use this template** de GitHub copia el repositorio completo, incluido el asistente. La demo de referencia usa Next.js 16.5 (App Router), Cloudflare Workers y R2 mediante [OpenNext](https://opennext.js.org/cloudflare/get-started). Los siguientes comandos corresponden a esa demo.

1. En GitHub elegí **Use this template**. Cloná el repositorio nuevo.
2. Instalá Node.js (`^22.22.2 || ^24.15.0 || >=26.0.0`) y la versión de Bun indicada en `.bun-version`. Esa versión incluye `bun lint` y `bun fmt`. Para `bun run lint:all` hacen falta además [uv](https://docs.astral.sh/uv/) y [gitleaks](https://github.com/gitleaks/gitleaks).
3. Ejecutá `bun install --frozen-lockfile` y `bun dev`. Abrí la URL que indique Next.js.
4. Subí una imagen o un archivo de texto. La aplicación usa R2 local y permite descargar el mismo archivo.

La demo de archivos solo se habilita en desarrollo. Para exponer un flujo de archivos en producción, integrá el módulo de almacenamiento con la autenticación y los permisos de tu aplicación. El binding R2 opera sin claves S3. Para subir directamente desde el navegador con URLs firmadas, consultá el [modo híbrido de Files SDK](https://files-sdk.dev/docs/adapters/r2).

## Entorno local con Portless

Con Node.js 24.15 o una versión compatible posterior, ejecutá `bun run dev:local` y abrí la URL que imprima Portless. El nombre sale de `package.json`. Cambialo al generar el proyecto para distinguir tus apps locales. `bun dev` arranca Next.js directamente y es la opción para probar el callback local de Google en un puerto fijo. [Configuración de Portless](https://portless.sh/configuration)

## Cloudflare

El entorno principal apunta al R2 simulado en desarrollo. En `wrangler.jsonc`, reemplazá los nombres de ejemplo de cada Worker y configurá un bucket distinto para `env.staging` y `env.production`. El binding `UPLOADS` se declara en cada entorno. Ejecutá `bunx wrangler login` y `bunx wrangler r2 bucket create <nombre>` para crear los buckets de tu proyecto.

Elegí el destino con el comando correspondiente. Cada comando fija el entorno para la validación y para el build.

```sh
bun run deploy:staging
bun run deploy:production
```

`setup:check` valida la configuración local y regenera los tipos con Wrangler. `deploy` ejecuta esa validación antes del build. Agregá `--dry-run` a cualquiera de los comandos de despliegue para compilar y verificar el paquete sin publicarlo. La verificación local no comprueba la existencia de buckets remotos. El build y CI funcionan sin iniciar sesión en Cloudflare. [Entornos de Wrangler](https://developers.cloudflare.com/workers/wrangler/environments/)

## Arquitectura, datos y cuentas

Usá la [guía de arquitectura hexagonal y aislamiento](docs/architecture.md) para decidir cómo separar datos por empresa o por usuario y cómo persistirlos con Drizzle y Neon. Si el proyecto tiene cuentas, aplicá la [receta de Better Auth con Google](docs/better-auth.md), que incluye la configuración de Google Cloud y el registro local de usuarios de prueba.

## Chequeo de tipos

Ejecutá `bun check` después de instalar, cambiar rutas o modificar bindings. En la raíz, ese comando invoca `bun run check:types`, que genera los tipos de Wrangler y Next.js. Después ejecuta [tsrs](https://github.com/oxc-project/tsrs) con `--fast`, sin emitir archivos ni compartir la caché incremental de TypeScript. Si ya tenés los tipos al día, usá `bun run check:tsrs` para repetir solo el análisis.

La CI y el pre-push usan el mismo chequeo con tsrs. Mantenemos TypeScript 6 para las herramientas que dependen de su API, como `typescript-eslint`. Next.js conserva su validación interna durante el build. En las aplicaciones generadas, `bun run check` prepara los tipos del framework y usa tsrs.

## Hooks y datos locales

`bun install` habilita el hook `pre-push` de `.githooks` con `git config core.hooksPath`, sin dependencias. Antes de subir, el hook exige un checkout limpio y corre `bun run check:pre-push`: revisa el tamaño de `.data` y después ejecuta a la vez `bun run check:types`, `bun lint --type-aware`, `bun run check:review-findings` y `bun run test`, cada uno en su proceso. Muestra cada chequeo al terminar (la salida completa solo de los que fallan, sin mezclarla con la de los otros) y un resumen con el tiempo en paralelo contra la suma en serie. Con `NO_COLOR`, sin terminal, en CI o dentro de un agente de IA la salida va en texto plano y sin spinner; Ctrl+C (SIGINT) o SIGTERM cortan los chequeos junto con sus procesos hijos y salen con 130 o 143. Definí `GIT_HOOKS=0` al instalar para no habilitarlo.

Guardá los datos locales de desarrollo en `.data/dev` y los temporales en `.data/tmp/<tarea>`. `bun run data:clean` lista las compilaciones, cachés y temporales sin uso con su tamaño y antigüedad, y los borra si confirmás (`-- --yes` borra sin preguntar y `-- --json` devuelve un informe). Nunca toca lo persistente ni lo que tenga un proceso activo. El pre-push falla si lo no persistente supera `DATA_LIMIT_MB` (150 MB por defecto; `0` desactiva el límite).

## Lint y análisis

`bun run lint:all` corre `golfo-lint all`, de [@golfo/lint](https://github.com/guidomodarelli/golfo-lint): el lint con el preset (`bun lint --type-aware`), código duplicado (jscpd), archivos, exports y dependencias sin uso (knip), ciclos y límites entre capas (dependency-cruiser), estilos (Stylelint), React (react-doctor), workflows de GitHub Actions (actionlint y zizmor) y secretos (gitleaks). Falla si alguno falla. Se llama `lint:all` y no `lint` porque Bun ejecuta un script `lint` del proyecto en lugar de su propio `bun lint`. Para correr uno solo: `bunx golfo-lint <análisis>` (por ejemplo `unused` o `workflows`).

knip extiende la configuración compartida de @golfo/lint desde `knip.config.js`. El runtime de UI SDK y Lucide se instalan de antemano para los componentes agregados con shadcn. La configuración compartida ya acepta el módulo `cloudflare:workers`, los subcomandos de Bun, las partes de los componentes de ReUI y los scripts que lanzan las pruebas. `.dependency-cruiser.js` solo le pasa el `tsconfig.json`; los artefactos de Next.js y OpenNext se generan en `.next/` y `.open-next/`. Las actions de los workflows van fijadas por SHA.

## Pruebas

`bun run test` usa el runner nativo de Bun con cuatro workers y aislamiento por archivo. Las pruebas de herramientas y lógica usan el entorno predeterminado sin DOM. Los archivos que prueban componentes con Testing Library declaran `// @vitest-environment jsdom`. Los imports de `vitest` usan la API compatible de Bun y conservan sus tipos. El límite de 30 segundos conserva el margen de las pruebas de herramientas que lanzan procesos reales.

```sh
bun run test                          # toda la suite
bun run test ./src/components/ui/alert.test.tsx
bun run test:shard 1/2                # el shard 1 de 2
```

Un shard (`--shard=i/N`) corre una porción de los archivos. En CI (`.github/workflows/ci.yml`) los jobs de tipos y formato, análisis de @golfo/lint, hallazgos de revisión, build y pruebas corren en paralelo. El job `CI` requiere que todos terminen bien. La preparación de cada job (Node, Bun e instalación con caché) está en `.github/actions/setup`. Si cambiás `matrix.shard`, medí el shard más lento y comprobá que la unión cubra toda la suite una vez.

En la comparación local de la migración, la suite pasó de 7,2 s con Vitest a 6,5 s con Bun. Ambos ejecutaron los mismos 92 casos de 11 archivos. Los dos shards de Bun cubrieron 18 y 74 casos, sin solaparse.

## Limpieza de worktrees

Los agentes abren un worktree por tarea. Para cerrar los que ya terminaron (su PR se mergeó o se cerró, o sus commits ya están en `main`) se usa [`@golfo/cleaner`](https://github.com/guidomodarelli/golfo-cleaner):

```sh
bun run clean:worktrees:check   # muestra qué cerraría y por qué conserva el resto
bun run clean:worktrees         # los cierra
```

Conserva el worktree principal, los que tuvieron actividad en los últimos 30 minutos, los que tienen un PR abierto y los que tienen cambios sin commitear. La rama y sus commits quedan: solo se borra la carpeta.

## Ramas de prueba en Neon

Para probar migraciones en una rama de Neon, completá `NEON_API_KEY` y `NEON_PROJECT_ID` en `.env.local`. `bun run db:branch:create <motivo>` crea `agent-<fecha>-<hora>-<motivo>` con vencimiento (`--ttl 4h` por defecto) y la registra en `.data/neon-test-branches.json`. `bun run db:branch:register <id>` registra una rama creada por otra vía. `bun run db:branch:check` falla mientras quede alguna rama de prueba, y con `--delete --yes` la borra (las hijas antes que sus padres) y espera a que Neon confirme el borrado antes de quitarla del registro. El registro admite ramas de varios proyectos y se escribe con un bloqueo entre procesos. Nunca borra la rama principal ni ramas protegidas o sin el prefijo `agent-`. [API de ramas de Neon](https://api-docs.neon.tech/reference/listprojectbranches)

## ReUI y bloques Pro

`components.json` configura el registro `@reui` con UI SDK de Vercel y el estilo Nova. Instalá componentes gratuitos con `bun run shadcn add @reui/<componente>`. Para bloques Pro, completá `REUI_LICENSE_KEY` en `.env.local` y configurá `@reui` con el objeto autenticado que indica la guía del registro. Los componentes de `@reui` se instalan en `src/components/reui`. Usá sus componentes compartidos desde las pantallas. Si el CLI genera imports de `cn`, reemplazalos por `cnfast` de `@/lib/utils`. La clave se usa al instalar bloques y queda fuera de Git y del build. [Registro de ReUI](https://reui.io/docs/registry)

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
| `bun dev`                        | Next.js en Node con R2 local                                                           |
| `bun run build`                  | Compilar Next.js y empaquetar el Worker                                                |
| `bun run preview`                | Previsualizar el build de producción                                                   |
| `bun check`                      | Generar los tipos y verificarlos con tsrs                                              |
| `bun run check:types`            | Ejecutar el mismo chequeo del pre-push y la CI                                         |
| `bun run check:tsrs`             | Verificar con tsrs sin regenerar los tipos                                             |
| `bun lint --type-aware`          | Bun con el preset de @golfo/lint                                                       |
| `bun run lint:all`               | Todos los análisis de @golfo/lint (`golfo-lint all`)                                   |
| `bun run check:review-findings`  | Verificar los hallazgos de revisión promovidos ([registro](docs/review-findings.json)) |
| `bun run report:review-findings` | Comparar la frecuencia de cada hallazgo antes y después de promoverlo                  |
| `bun format`                     | Aplicar formato con Bun                                                                |
| `bun fmt --check`                | Verificar formato                                                                      |
| `bun run test`                   | Ejecutar las pruebas con Bun                                                           |
| `bun run test:ui`                | Comprobar la interfaz en Chromium a anchos móvil y de escritorio                       |
| `bun run test:shard 1/2`         | Ejecutar un shard con Bun                                                              |
| `bun run check:pre-push`         | Validar antes de subir, con los chequeos en paralelo                                   |
| `bun run clean:worktrees`        | Cerrar los worktrees terminados                                                        |
| `bun run data:clean`             | Limpiar datos descartables de `.data`                                                  |
| `bun run db:branch:check`        | Verificar ramas de prueba de Neon                                                      |

Para comprobar el paquete de producción, ejecutá `bun run build` y después `bun run test:preview`. Playwright levanta el Worker local y comprueba que el formulario esté ausente y que los endpoints de subida y descarga devuelvan 404. Ambas suites de navegador requieren Chromium.

Para las verificaciones de interfaz en desarrollo, instalá Chromium con `bun x playwright install chromium` y ejecutá `bun run test:ui`. La prueba abre la demo real de archivos con el servidor local y mide la jerarquía del título, la etiqueta y la ayuda, junto con el espaciado a 320, 360 y 1280 px.

El harness de lint exige que las primitivas de Radix UI, Base UI y Headless UI se importen desde los componentes compartidos de `src/components/ui`. Las páginas y los flujos consumen esos componentes. Ejecutá `bun run check:review-findings` para comprobar ejemplos aceptados y rechazados. Si el proyecto adopta otra biblioteca de primitivas, incorporala a la regla existente.

La regla «Lo principal primero» de [AGENTS.md](AGENTS.md) se verifica con el registro `tests/browser/main-screens.ts`: `bun run test` comprueba que cada pantalla del router tenga entrada y `bun run test:ui` abre cada una en Chromium (1440x900 y 390x844) para comprobar que su protagonista se vea sin scroll, que su tarea frecuente no pase de los clics registrados y que los botones de solo ícono tengan nombre accesible y tooltip. Al agregar una pantalla, sumá su entrada al registro.

La plantilla no incluye un alta con editor inline. Cuando el producto incorpore el primer alta, probá X y Escape en el editor real y verificá que el registro siga ausente y que no se ejecute su operación de guardado.

Para proyectos con releases versionados, consultá [@golfo/rp](https://github.com/guidomodarelli/golfo-rp) y elegí la configuración de release según el despliegue del proyecto.
