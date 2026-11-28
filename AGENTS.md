# Instrucciones del proyecto

## Orquestación de agentes

- El agente principal orquesta los cambios. Antes de editar o reasignar trabajo, identificá el resultado verificable de cada cambio y mantené en la conversación un mapa de cambio → subagente → estado. Consultá los agentes activos al recibir un pedido nuevo o retomar una sesión.
- Para cada cambio independiente, creá un subagente nuevo. Dale el objetivo, los archivos o módulos que puede editar, las dependencias y las pruebas que debe ejecutar. El agente asignado lleva también los tests, la documentación y las correcciones que correspondan a ese cambio.
- Si el pedido amplía, corrige o desbloquea un cambio ya asignado, enviáselo al mismo subagente mediante su identificador. Si quedó inactivo, retomá su sesión cuando la herramienta lo permita. Si el agente ya no se puede recuperar, asigná un reemplazo y pasale el trabajo realizado y lo que falta.
- Paralelizá cambios que pueden avanzar por separado. Si comparten archivos o un contrato que todavía está cambiando, ordená las entregas o asigná un único responsable de esas ediciones. Los subagentes informan al orquestador si detectan otro cambio para que decida la asignación.
- Usá las herramientas nativas disponibles para crear, enviar instrucciones, retomar y esperar a los subagentes. Si alcanzás el límite de concurrencia, encolá los cambios. Si la sesión carece de delegación, informalo y ejecutá los cambios secuencialmente.
- El orquestador revisa los diffs, integra los resultados, verifica el conjunto y comunica el estado final. Los subagentes reportan sus archivos cambiados, pruebas y bloqueos al orquestador.

## Reglas reutilizables y el template

- Este repositorio es el template `guidomodarelli/react-web-template` o una aplicación creada a partir de él. Cuando el usuario dé una instrucción o una regla que sirva para otros proyectos (por ejemplo, limpiar datos locales o worktrees sin uso), aplicala en este repositorio y llevala también al template original con un PR propio. Si este repositorio es el template, alcanza con ese PR.
- En el template, redactá la regla en forma genérica, sin el nombre, el dominio ni los datos de la aplicación donde surgió. Adaptá constantes, textos y ejemplos, y dejá fuera lo que solo tenga sentido en esa aplicación.

## Interfaz

- No uses tarjetas (`Card` ni contenedores visuales equivalentes) salvo como último recurso. Priorizá estructuras planas: encabezados, alineación, espaciado, listas, tablas y separadores discretos. Antes de introducir una tarjeta, justificá qué necesidad de uso no resuelve una estructura plana. La regla vale también al adaptar bloques de ReUI.
- Usá componentes compartidos del proyecto para toda la interfaz. Importá las librerías externas solo dentro de un componente compartido y usá ese componente desde las páginas. Si un patrón ya existe, ajustalo en su implementación común; si está duplicado, extraelo y aplicalo en los lugares equivalentes.
- Los popovers, menús desplegables, listas de selección y tooltips quedan por encima del contenido, la barra superior y los modales. Solo los cubren los diálogos que ellos mismos abren y los avisos flotantes. Usá la escala de capas `--layer-*` de `src/styles.css` desde los componentes compartidos, sin `z-index` propio por pantalla. Un popover siempre entra en el viewport: primero se reubica y, si no alcanza, su cuerpo hace scroll interno con encabezado y pie visibles.
- Ante un problema visual, buscá la causa en los componentes y estilos compartidos y corregilo en la fuente reutilizable. Revisá cada cambio visible en el navegador, en escritorio y en móvil, con textos largos y estados límite, antes de darlo por terminado.

## Skills

- Consultá [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) antes de implementar HTML, CSS o APIs del navegador.
- Usá [Impeccable](https://github.com/pbakaus/impeccable) para diseñar, revisar o pulir la interfaz.
- Consultá [Better Interfaces](https://aifroui.dev/skills) para decisiones de interfaz cuando la skill esté disponible en tu agente.

## Stack

- Usá TanStack Start, React y TypeScript. Mantené activo React Compiler con el plugin oficial de Babel.
- Elegí ReUI para componentes y bloques. Instalalos mediante shadcn. Usá `cnfast` desde `@/lib/utils` para las clases, también al incorporar código generado.
- Usá Zod para datos externos y Temporal para fechas. Evaluá `@js-temporal/polyfill` según el soporte requerido.
- Elegí TanStack Table para tablas interactivas y TanStack Query para datos del servidor. Usá estado local de React primero y Zustand para estado de cliente compartido.
- Cuando haya cuentas de usuario, seguí la [receta de Better Auth con Google](docs/better-auth.md) y configurá el cliente OAuth en Google Cloud. El modo de email y contraseña se activa únicamente para pruebas locales.
- Elegí Motion para animaciones, Fontsource para tipografía, [TanStack Charts](https://tanstack.com/charts/latest) para gráficos con equivalente textual, Pragmatic Drag and Drop con alternativa de teclado y hotkeys-js para atajos.
- Guardá imágenes y archivos en Cloudflare R2 mediante Files SDK desde el servidor. Elegí acceso por objeto según los permisos del proyecto.

## Arquitectura y datos

- Aplicá [arquitectura hexagonal](docs/architecture.md) desde el primer caso de uso. Mantené el dominio independiente de TanStack Start, Better Auth, Drizzle y Cloudflare.
- Usá Drizzle ORM con Neon Postgres para persistencia relacional y Drizzle Kit para migraciones.
- Definí si cada recurso es global, privado por usuario o compartido por tenant. Aplicá el alcance autorizado en repositorios, almacenamiento y caché. Validá membresía y permisos en el servidor.

## Datos locales en `.data`

- `.data/` está fuera de Git. `.data/dev` (datos de desarrollo), `.data/backups` y `.data/neon-test-branches.json` se conservan. `.data/test` guarda compilaciones y cachés de pruebas que se regeneran.
- Los datos temporales van a `.data/tmp/<tarea>`, creados con `createTemporaryDataDirectory` de `scripts/data-storage.ts`, y se borran al terminar. Reutilizá una misma carpeta para compilaciones de comparación en vez de numerarlas.
- Un proceso que sirve datos desde `.data` (por ejemplo, un servidor de pruebas que usa la compilación de `.data/test`) los marca con `registerDataOwner` y quita la marca al salir: `data:clean` no borra lo que tiene un proceso vivo, sin importar su antigüedad, y vuelve a revisarlo justo antes de borrar.
- `bun run data:clean` lista y borra lo descartable. El pre-push falla si lo no persistente de `.data` supera `DATA_LIMIT_MB` (150 MB por defecto) y avisa si quedan restos viejos.

## Ramas de prueba en Neon

- Cada rama de Neon creada para probar una migración o un flujo cuesta mientras exista. Creala con `bun run db:branch:create <motivo>`, que le pone el prefijo `agent-` y un vencimiento en Neon. Si la creaste por otra vía (MCP de Neon, consola o `neonctl`), registrala enseguida con `bun run db:branch:register <id-de-rama>`.
- Al terminar la prueba, aunque haya fallado, borrá la rama y corré `bun run db:branch:check`. La tarea no está terminada mientras el comando termine con un código distinto de 0. Usá `--json` para leer el resultado y el comando exacto de borrado de cada rama.
- `bun run db:branch:check --delete --yes` borra solo las ramas registradas o con el prefijo `agent-`. Nunca borres la rama principal ni ramas del usuario sin ese prefijo.
- Los comandos usan `NEON_API_KEY` y `NEON_PROJECT_ID` de `.env.local`. Si faltan, pedile al usuario que los cargue.

## Validación

- Ejecutá `bun check`, `bun lint --type-aware`, `bun fmt --check`, `bun run test` y `bun run build`. Para aplicar formato usá `bun format`.
- Usá Vitest 5 y Testing Library para los flujos de aplicación. Reservá `bun test` para suites separadas que prueben el runtime de Bun.
- Usá `@golfo/rp` cuando el proyecto requiera releases versionados.
- Landmines se ejecuta en las suites con `bun lint` para detectar aserciones condicionales, esperas fijas y mecanismos que ocultan pruebas inestables.
- `bun install` habilita el hook `pre-push` de `.githooks` (script `prepare`). El hook exige un checkout limpio en el commit que se sube y corre `bun run check:pre-push`: tamaño de `.data`, tipos, lint y tests. No lo saltees con `--no-verify`.

## Commits y pull requests

- Autorización establecida por el usuario: al terminar un cambio pedido, commiteá, pusheá y abrí el PR sin preguntar. Gestionalo con el loop de Codex (`codex-autofix-loop`) hasta mergearlo con la review limpia y la CI en verde.
- Si el PR trae migraciones de base de datos, aplicalas en producción después del merge: tomá antes un snapshot de Neon y verificá después con consultas de solo lectura.
