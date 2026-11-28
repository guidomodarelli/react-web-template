# Instrucciones del proyecto

## Orquestación de agentes

- El agente principal orquesta los cambios. Antes de editar o reasignar trabajo, identificá el resultado verificable de cada cambio y mantené en la conversación un mapa de cambio → subagente → estado. Consultá los agentes activos al recibir un pedido nuevo o retomar una sesión.
- Para cada cambio independiente, creá un subagente nuevo. Dale el objetivo, los archivos o módulos que puede editar, las dependencias y las pruebas que debe ejecutar. El agente asignado lleva también los tests, la documentación y las correcciones que correspondan a ese cambio.
- Si el pedido amplía, corrige o desbloquea un cambio ya asignado, enviáselo al mismo subagente mediante su identificador. Si quedó inactivo, retomá su sesión cuando la herramienta lo permita. Si el agente ya no se puede recuperar, asigná un reemplazo y pasale el trabajo realizado y lo que falta.
- Paralelizá cambios que pueden avanzar por separado. Si comparten archivos o un contrato que todavía está cambiando, ordená las entregas o asigná un único responsable de esas ediciones. Los subagentes informan al orquestador si detectan otro cambio para que decida la asignación.
- Usá las herramientas nativas disponibles para crear, enviar instrucciones, retomar y esperar a los subagentes. Si alcanzás el límite de concurrencia, encolá los cambios. Si la sesión carece de delegación, informalo y ejecutá los cambios secuencialmente.
- El orquestador revisa los diffs, integra los resultados, verifica el conjunto y comunica el estado final. Los subagentes reportan sus archivos cambiados, pruebas y bloqueos al orquestador.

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
- Imponé invariantes, no implementaciones: una regla o una verificación automática exige un resultado observable (los datos externos se validan en el borde, una capa no importa a otra, un cambio entre capas tiene su e2e) y deja libre cómo lograrlo. No fijes una librería, un patrón ni una forma de escribir el código que el proyecto no haya decidido ya.
- El lint verifica los límites de la arquitectura desde el primer archivo de cada capa (`scripts/lint/harness-rules.js`): `src/domain` no importa casos de uso, adaptadores, servidor, interfaz ni frameworks; `src/application` no importa adaptadores ni proveedores concretos; `src/components` toma de `src/server` y `src/adapters` solo tipos. Si un cambio necesita cruzar un límite, acordalo antes de relajar la regla.

## Validación

- Ejecutá `bun check`, `bun lint --type-aware`, `bun run check:review-findings`, `bun fmt --check`, `bun run test` y `bun run build`. Para aplicar formato usá `bun format`.
- Usá Vitest 5 y Testing Library para los flujos de aplicación. Reservá `bun test` para suites separadas que prueben el runtime de Bun.
- Usá `@golfo/rp` cuando el proyecto requiera releases versionados.
- Landmines se ejecuta en las suites con `bun lint` para detectar aserciones condicionales, esperas fijas y mecanismos que ocultan pruebas inestables.
- Escribí cada verificación automática nueva (regla de lint, script, mensaje de una aserción) para quien la va a corregir, persona o agente, con el formato `ERROR: <qué falló> POR QUÉ: <por qué importa> CÓMO: <cómo arreglarlo>`, y el archivo, la línea o el comando concreto.

### Jerarquía de validación

Cada nivel detecta errores que el anterior no ve: las pruebas aisladas no muestran una interfaz que no coincide entre dos piezas, un estado que no llega a la pantalla, un recurso que no se libera, una diferencia del build real ni un error del servidor que no llega a la interfaz.

1. Pruebas chicas: dominio, casos de uso con puertos de prueba y componentes con Vitest. Siempre deben pasar.
2. Integración: adaptadores contra sus dependencias reales o desechables (una rama de Neon, un bucket de prueba). Obligatorias cuando el cambio toca `src/adapters` o `src/server`.
3. Recorridos end-to-end con Playwright contra el build: obligatorios cuando el cambio cruza componentes, por ejemplo una pantalla y la función de servidor o la base que la respalda, una sesión o un permiso. La plantilla no trae Playwright: sumalo con el primer flujo que cruce la interfaz y el servidor, y desde ahí cada flujo así suma su recorrido.

- Cuando el cambio cruza capas, repasá los seis tipos de defecto de frontera de `docs/defectos-de-frontera.md` (desajuste de interfaz, propagación de estado, ciclo de vida de recursos, dependencia del entorno, permisos en el build empaquetado y propagación de errores a la interfaz) y sumá el recorrido o la verificación que falte.
- Saltear un nivel obligatorio deja la tarea sin terminar. Si no se puede correr, informalo como pendiente con el motivo.
- Una prueba de componente que reemplaza la respuesta del servidor no prueba el contrato entre la pantalla y el servidor: ese contrato lo cubre un e2e o una prueba de integración.

## Promoción de hallazgos de revisión

Cada tipo de error nuevo que encuentra una revisión (Codex, Claude, una persona o el propio agente al revisar) se convierte en una verificación automatizada, además de corregirse. Así la próxima vez lo detecta la máquina y no la revisión.

- **Cuándo es un tipo nuevo.** El hallazgo describe una clase de error que puede repetirse en otro lugar (un patrón de código, un contrato entre piezas, una convención de `AGENTS.md`) y ninguna entrada de `docs/review-findings.json` lo cubre en su `errorType`. Si ya hay una entrada, sumá la ocurrencia; si su verificación no lo detectó, la verificación tiene una brecha y ampliarla es parte del arreglo. No se promueven las preferencias de redacción ni los errores que dependen de un único dato.
- **Qué verificación elegir.** La más barata que lo detecte siempre:
  1. Regla de lint en `scripts/lint/harness-rules.js` cuando el error se reconoce en la forma del código (un import, una llamada, un parámetro, la estructura de una prueba). Cada regla trae su mensaje (qué, por qué, cómo) y una muestra con el error y otra corregida.
  2. Prueba de regresión con Vitest cuando el error vive en la lógica de un módulo o de un componente.
  3. Recorrido e2e cuando el error aparece entre componentes (ver «Jerarquía de validación»).
  4. Chequeo de script en CI cuando el error es del repositorio: archivos, configuración, migraciones o dependencias.
- **Tiene que fallar sin el arreglo.** Antes de cerrar, comprobá que la verificación falla con el código anterior: revertí el arreglo en tu copia y corré la prueba, o dejá que el control lintee la muestra con el error.
- **Código que ya tenía el error.** Una regla de lint nueva puede encontrar casos anteriores. Registralos con `bun lint --suppress-rule review-findings/<id>` en `eslint-suppressions.json` para que la regla bloquee solo los nuevos, y no sumes ahí errores de código que estás escribiendo. Al corregir uno de esos casos, ejecutá `bun lint --prune-suppressions` y commiteá el archivo.
- **Registro.** Agregá o actualizá la entrada en `docs/review-findings.json` en el mismo cambio que el arreglo: `id`, `errorType`, `occurrences` (el enlace al comentario de la revisión, o `own review` si salió de la revisión propia, y su instante UTC en `at`), `promotedAt` (el instante en que la verificación llegó a main o el del commit que la agrega) y `verifications` (la regla, o el archivo y el nombre de la prueba). Si todavía no se puede automatizar, explicá el motivo en `pending`; una entrada sin verificación ni motivo no pasa el control.
- **Cierre del hilo.** La respuesta al comentario de la revisión nombra la verificación que se agregó.
- **Frecuencia.** `bun run report:review-findings` compara cuántas veces apareció cada tipo antes y después de su promoción. Si un tipo ya promovido vuelve a aparecer, sumá la ocurrencia: el control avisa y la verificación tiene que ampliarse para detectarlo.
- **Control.** `bun run check:review-findings` valida el registro, comprueba que cada regla marque su muestra y no la corrección, y busca los errores promovidos en todo el código. Corre en CI en cada push y pull request, incluidos los commits que agrega un revisor automático.
