# Instrucciones del proyecto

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

## Validación

- Ejecutá `bun check`, `bun lint --type-aware`, `bun fmt --check`, `bun run test` y `bun run build`. Para aplicar formato usá `bun format`.
- Usá Vitest 5 y Testing Library para los flujos de aplicación. Reservá `bun test` para suites separadas que prueben el runtime de Bun.
- Usá `@golfo/rp` cuando el proyecto requiera releases versionados.
- Landmines se ejecuta en las suites con `bun lint` para detectar aserciones condicionales, esperas fijas y mecanismos que ocultan pruebas inestables.
