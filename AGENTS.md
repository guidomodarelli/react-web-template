<!-- prettier-ignore-start -->

<!-- BEGIN AGENT-READY MANAGED -->
<!-- Managed by agent-ready-setup: content inside this block is replaced on every sync. Add project instructions outside it. -->
## Rules

Claude Code already loads these rules from `.claude/rules/`; do not read them again. Other agents read and follow each file listed below.

Rules, skills, agents, commands, and hooks published by agent-ready-setup are managed and pinned in `.agents/agent-ready.lock.json`: do not edit them. The next apply overwrites any local edit. To add or change behavior, create a new rule under `.agents/rules/` (listed below as a project rule) or a new skill.

- Read and follow `.agents/rules/browser-before-user-questions.md`.
- Read and follow `.agents/rules/findings-become-checks.md`.
- Read and follow `.agents/rules/language-consistency.md`.
- Read and follow `.agents/rules/speculative-complexity-approval.md`.
- Read and follow `.agents/rules/task-contract.md`.
- Read and follow `.agents/rules/ui-critique.md`.
- Read and follow `.agents/rules/user-actions-first.md`.
- Read and follow `.agents/rules/verify-changes.md`.

## Centralización recursiva de instrucciones

`AGENTS.md` es fuente canónica para instrucciones de agente. Regla aplica a cada `CLAUDE.md` del proyecto, tanto en raíz como en subdirectorios.

Para cada `CLAUDE.md`, usar únicamente `AGENTS.md` hermano ubicado en mismo directorio. Nunca sustituirlo por `AGENTS.md` de raíz, directorio padre u otro nivel.

Cuando usuario solicite agregar, modificar o eliminar contenido de cualquier `CLAUDE.md`:

1. Identificar directorio exacto de `CLAUDE.md` solicitado.
2. Resolver `AGENTS.md` hermano en ese directorio.
3. Aplicar cambio en `AGENTS.md`.
4. No editar directamente `CLAUDE.md`.
5. Evitar instrucciones duplicadas o contradictorias entre ambos archivos.

La referencia `@AGENTS.md` se resuelve relativa al directorio que contiene `CLAUDE.md`.
<!-- END AGENT-READY MANAGED -->

<!-- prettier-ignore-end -->

# Instrucciones del proyecto

## Orquestación de agentes

- El agente principal orquesta los cambios. Antes de editar o reasignar trabajo, identificá el resultado verificable de cada cambio y mantené en la conversación un mapa de cambio → subagente → estado. Consultá los agentes activos al recibir un pedido nuevo o retomar una sesión.
- Para cada cambio independiente, creá un subagente nuevo. Dale el objetivo, los archivos o módulos que puede editar, las dependencias y las pruebas que debe ejecutar. El agente asignado lleva también los tests, la documentación y las correcciones que correspondan a ese cambio.
- Si el pedido amplía, corrige o desbloquea un cambio ya asignado, enviáselo al mismo subagente mediante su identificador. Si quedó inactivo, retomá su sesión cuando la herramienta lo permita. Si el agente ya no se puede recuperar, asigná un reemplazo y pasale el trabajo realizado y lo que falta.
- Paralelizá cambios que pueden avanzar por separado. Si comparten archivos o un contrato que todavía está cambiando, ordená las entregas o asigná un único responsable de esas ediciones. Los subagentes informan al orquestador si detectan otro cambio para que decida la asignación.
- Usá las herramientas nativas disponibles para crear, enviar instrucciones, retomar y esperar a los subagentes. Si alcanzás el límite de concurrencia, encolá los cambios. Si la sesión carece de delegación, informalo y ejecutá los cambios secuencialmente.
- El orquestador revisa los diffs, integra los resultados, verifica el conjunto y comunica el estado final. Los subagentes reportan sus archivos cambiados, pruebas y bloqueos al orquestador.
- Los cambios chicos y puntuales (una línea, un texto, un color) los hace el orquestador directamente: delegarlos cuesta más que hacerlos. Hacerlo directo no saltea nada: corré las mismas pruebas y verificaciones que correría un subagente. Si el cambio toca comportamiento, datos o un contrato, ya no es chico y se delega.

## Reglas reutilizables y el template

- Este repositorio es el template `guidomodarelli/react-web-template` o una aplicación creada a partir de él. Cuando el usuario dé una instrucción o una regla que sirva para otros proyectos (por ejemplo, limpiar datos locales o worktrees sin uso), aplicala en este repositorio y llevala también al template original con un PR propio. Si este repositorio es el template, alcanza con ese PR.
- En el template, redactá la regla en forma genérica, sin el nombre, el dominio ni los datos de la aplicación donde surgió. Adaptá constantes, textos y ejemplos, y dejá fuera lo que solo tenga sentido en esa aplicación.

## Interfaz

- Marcá una jerarquía visual y tipográfica clara. Distinguí título de pantalla, encabezados de sección, etiquetas de campo y texto auxiliar con tamaño, peso, color y espaciado. Comprobá en los anchos habituales, incluido móvil, que cada nivel se reconozca y que el texto secundario siga siendo legible.
- Diseñá interfaces limpias, sutiles, modernas y minimalistas. No uses tarjetas (`Card` ni contenedores visuales equivalentes). Organizá el contenido con encabezados, alineación, espaciado, filas, listas, tablas y separadores discretos. La regla también vale al adaptar componentes y bloques de ReUI.
- Evitá círculos alrededor de iconos y contenedores, bordes o fondos decorativos que se puedan eliminar. Para un menú de tres puntos, usá el icono sin contorno permanente y conservá el área de interacción, el foco visible y el nombre accesible.
- Agregá un contenedor visual o estructural solo si cumple una función concreta de agrupación semántica, interacción, disposición o accesibilidad.
- ReUI es la base visual de toda la interfaz, desde los controles individuales hasta las pantallas completas. Respetá la jerarquía del preset de ReUI del proyecto en la tipografía (familia, tamaño, peso e interlineado), las dimensiones de controles e íconos, los márgenes, el relleno interno, las separaciones y los radios.
- Si un componente propio o de otra biblioteca, incluida Arc UI, resuelve mejor la interacción, conservá su estructura y comportamiento útiles y aplicá la escala de ReUI en el componente compartido. Reutilizá los tokens y las variantes existentes. Evitá que los estilos globales o de una pantalla sobrescriban esas medidas.
- Compará los estilos calculados en el navegador con la variante equivalente de ReUI en escritorio y móvil. Comprobá que se distingan el dato principal, la acción, las etiquetas y las ayudas. Conservá la semántica, el foco visible, la legibilidad y el área táctil al adaptar las medidas.
- Usá componentes compartidos del proyecto para toda la interfaz. Importá las librerías externas solo dentro de un componente compartido y usá ese componente desde las páginas. Si un patrón ya existe, ajustalo en su implementación común; si está duplicado, extraelo y aplicalo en los lugares equivalentes.
- Antes de crear o corregir un componente visual, buscá equivalentes en todo el proyecto. Si aparece un componente de interfaz nuevo, ubicalo como reutilizable aunque por ahora tenga un solo uso. Modificá el componente común para los cambios que correspondan a todos sus usos.
- En las altas con editor inline, mantené un borrador y persistilo solo al confirmar. La X y Escape cancelan el alta sin persistir, sincronizar ni ejecutar efectos externos. Al cancelar la edición de un elemento existente, conservá el original. Reutilizá el editor compartido para distinguir ambos casos.
- Los popovers, menús desplegables, listas de selección y tooltips quedan por encima del contenido, la barra superior y los modales. Solo los cubren los diálogos que ellos mismos abren y los avisos flotantes. Usá la escala de capas `--layer-*` de `src/styles.css` desde los componentes compartidos, sin `z-index` propio por pantalla. Un popover siempre entra en el viewport: primero se reubica y, si no alcanza, su cuerpo hace scroll interno con encabezado y pie visibles.
- Ante un problema visual, buscá la causa en los componentes y estilos compartidos y corregilo en la fuente reutilizable. Revisá cada cambio visible en el navegador, en escritorio y en móvil, con textos largos y estados límite, antes de darlo por terminado.

## Lo principal primero

Cada pantalla existe para una tarea: diseñala para que esa tarea salga rápido, con pocos clics y sin buscar.

- **Un protagonista por pantalla.** Identificá qué viene a ver o a hacer la persona en esa sección y mostralo apenas entra, sin pasos intermedios. Si hay varios, abrí el último que usó o el siguiente pendiente. El listado y la creación quedan a un clic (migas de pan, botón «Nuevo»), no delante.
- **Jerarquía por frecuencia de uso.** Lo que se usa en cada visita va visible y a un clic, con ícono y texto. Lo ocasional va en un menú «⋯». Lo complementario (contexto, configuración, extras) se abre a pedido en un panel lateral, una hoja, pestañas o un plegable, y nunca empuja hacia abajo lo principal. Si el estado convierte una acción ocasional en el próximo paso, sube a botón.
- **Detalle a pedido.** En una lista o un texto, junto a cada ítem va solo un indicador (un ícono, una marca), y el detalle se abre al tocarlo. Lo que es una sugerencia se muestra como opcional.
- **Solo llama la atención lo que pide acción.** Un faltante o un error se destaca; los contadores, estados y metadatos van en tono neutro.
- **Íconos y tooltips.** Los botones llevan ícono. Si es solo ícono, lleva tooltip y nombre accesible. El tooltip dice qué hace o qué hay adentro.
- **Componentes con motivo.** El panel, las pestañas, el plegable, el menú o las migas de pan de la librería se usan cuando resuelven un punto de esta lista, no por tenerlos.
- **Esconder no es perder.** Lo plegado o abierto en un panel conserva lo que la persona escribió: se guarda al cerrar, sigue montado si la página lo lee del DOM, y lo que está abierto sobrevive a un refresco de datos.
- **En el celular, lo mismo.** Lo principal va primero y lo demás se abre en hojas desde abajo.
- **Pedile poco a la persona.** Lo que la app sugiere hacer fuera de la pantalla (preparar algo, completar datos) es lo mínimo, con lo que ya tiene a mano.
- **Medilo.** Antes y después de cambiar un flujo, contá los clics y el scroll de la tarea más frecuente, en escritorio y en celular: tienen que bajar, o al menos no subir.

### Verificaciones automáticas de «Lo principal primero»

El registro de pantallas principales es `tests/browser/main-screens.ts` (`mainScreens`). Cada pantalla con ruta propia tiene una entrada con su ruta, la dirección de prueba (con sus datos), su protagonista (rol y nombre accesible) y su tarea más frecuente con el máximo de clics que cuesta hoy. Las rutas de `/api` no son pantallas.

- **Pantalla registrada** (`tests/browser/main-screens.test.ts`, en `bun run test`): compara el registro con las páginas de `src/app/` del App Router. Una pantalla nueva sin entrada, o una entrada de una ruta que ya no existe, hace fallar la prueba.
- **Lo principal a la vista** (`tests/browser/main-first.browser.ts`, en `bun run test:ui`): el protagonista de cada pantalla entra completo en el primer viewport a 1440x900 y a 390x844.
- **Clics de la tarea frecuente** (mismo archivo): la tarea de cada pantalla se hace en Chromium contando los clics reales y falla si pasa de `maxClicks`. Fijalo en lo que cuesta hoy; bajarlo cuando el flujo mejora es parte del cambio.
- **Botones de solo ícono** (mismo archivo): todo botón o link sin texto visible tiene nombre accesible y muestra un tooltip al pasar el mouse y al recibir el foco.

Para sumar una pantalla, agregá su entrada a `mainScreens` en el mismo cambio que la ruta: `protagonist` es lo que la persona viene a hacer, y `frequentTask.run` hace la tarea de punta a punta con datos de prueba y termina cuando el resultado es visible. Si el protagonista o la tarea cambian de verdad, corregí la entrada y explicalo en el PR.

«Esconder no es perder» todavía no tiene verificación automática: la plantilla no trae un plegable ni un panel con campos editables. Al incorporar el primero, probalo en Chromium (escribir, cerrar o plegar y comprobar que lo escrito sigue) y sumá ese recorrido a `tests/browser`.

## Skills

- Antes de responder o implementar cada pedido, aplicá `golfo-kit:kiss`. Comprobá si lo que ya existe resuelve la necesidad actual. Si detectás sobreingeniería, avisá antes de construir y proponé una alternativa concreta. Explicá qué trabajo ahorra y qué se pierde. Usala si cumple el objetivo y respeta las decisiones explícitas del usuario.
- Si el pedido afecta una pantalla o interacción, aplicá también `golfo-frontend:ui-simplification`. Compará los pasos de la tarea habitual y evitá agregar controles o pantallas innecesarios. Conservá datos, accesibilidad, permisos y validaciones.
- Cargá cada skill aplicable una vez por contexto. Si falta, avisá y seguí estos criterios con las herramientas disponibles.

- Consultá [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) antes de implementar HTML, CSS o APIs del navegador.
- Usá [Impeccable](https://github.com/pbakaus/impeccable) para diseñar, revisar o pulir la interfaz.
- Consultá [Better Interfaces](https://aifroui.dev/skills) para decisiones de interfaz cuando la skill esté disponible en tu agente.

## Stack

- Para proyectos nuevos usá `bun run init:app`. Conservá TanStack Start como opción predeterminada del asistente y de los flags, y Next.js 16.5 como alternativa. Mantené activo el React Compiler nativo de Oxc para TanStack Start. Al modificar el generador, probá ambos frameworks con Cloudflare y Vercel. La matriz `generated` de CI instala y prueba cada aplicación fuera del repositorio.
- En la demo de este repositorio usá Next.js 16.5 con App Router, React y TypeScript. Consultá la documentación de la versión instalada en `node_modules/next/dist/docs/` y revisá los avisos de seguridad de Next.js al actualizar. Mantené activo React Compiler en `next.config.ts`. Usá componentes de servidor por defecto y reservá `"use client"` para la parte interactiva.
- Elegí ReUI con UI SDK de Vercel y el estilo Nova por defecto para componentes y bloques. Instalalos mediante shadcn con el registro `@reui`. Usá `cnfast` desde `@/lib/utils` para las clases, también al incorporar código generado.
- Usá Zod para datos externos y Temporal para fechas. Evaluá `@js-temporal/polyfill` según el soporte requerido.
- Elegí TanStack Table para tablas interactivas y TanStack Query para datos del servidor. Usá estado local de React primero y Zustand para estado de cliente compartido.
- Cuando haya cuentas de usuario, seguí la [receta de Better Auth con Google](docs/better-auth.md) y configurá el cliente OAuth en Google Cloud. El modo de email y contraseña se activa únicamente para pruebas locales.
- Elegí Motion para animaciones, Fontsource para tipografía, [TanStack Charts](https://tanstack.com/charts/latest) para gráficos con equivalente textual, Pragmatic Drag and Drop con alternativa de teclado y hotkeys-js para atajos.
- Guardá imágenes y archivos en Cloudflare R2 mediante Files SDK desde el servidor. Elegí acceso por objeto según los permisos del proyecto.

## Arquitectura y datos

- Aplicá [arquitectura hexagonal](docs/architecture.md) desde el primer caso de uso. Mantené el dominio independiente de Next.js, Better Auth, Drizzle y Cloudflare.
- Usá Drizzle ORM con Neon Postgres para persistencia relacional y Drizzle Kit para migraciones.
- Definí si cada recurso es global, privado por usuario o compartido por tenant. Aplicá el alcance autorizado en repositorios, almacenamiento y caché. Validá membresía y permisos en el servidor.
- Imponé invariantes, no implementaciones: una regla o una verificación automática exige un resultado observable (los datos externos se validan en el borde, una capa no importa a otra, un cambio entre capas tiene su e2e) y deja libre cómo lograrlo. No fijes una librería, un patrón ni una forma de escribir el código que el proyecto no haya decidido ya.
- El lint verifica los límites de la arquitectura desde el primer archivo de cada capa (`scripts/lint/layer-boundaries.js`), con `import`, `export … from`, `import()` y `require()`, rutas relativas desde cualquier carpeta y paquetes con sus subpaths: `src/domain` no importa casos de uso, adaptadores, servidor, interfaz ni frameworks; `src/application` no importa adaptadores ni proveedores concretos; `src/components` toma de `src/server` y `src/adapters` solo tipos. Si un cambio necesita cruzar un límite, acordalo antes de relajar la regla.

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

## Ante un problema reportado: la causa raíz

- Cuando el usuario cuenta un problema de cualquier tipo (lo describe, muestra una pantalla, una captura o un error), andá directo a la causa de origen y arreglala ahí, no el síntoma: reproducilo y seguí el flujo hasta la pieza que lo produce.
- Al reportar el arreglo, explicá la causa con evidencia (archivo y línea, log, dato) y por qué el arreglo la elimina.
- No apliques parches que tapen el síntoma (un fallback, un reintento, un valor por defecto, ocultar el error), ni como paso previo ni como contención.

## Validación

- En la raíz, `bun check` invoca `bun run check:types` para generar los tipos y verificarlos con tsrs. Ejecutalo una sola vez. Si los tipos generados siguen vigentes, podés iterar con `bun run check:tsrs`. En los proyectos generados usá `bun run check`.
- Ejecutá `bun check`, `bun lint --type-aware`, `bun run lint:all` (todos los análisis de `golfo-lint all`), `bun run check:review-findings`, `bun fmt --check`, `bun run test` y `bun run build`. Para aplicar formato usá `bun format`.
- Ejecutá la suite con `bun run test`, que llama a `bun test`. Usá Testing Library para los flujos de aplicación. Conservá los imports de `vitest` cuando usen su API compatible y sus tipos.
- Usá `@golfo/rp` cuando el proyecto requiera releases versionados.
- Landmines se ejecuta en las suites con `bun lint` para detectar aserciones condicionales, esperas fijas y mecanismos que ocultan pruebas inestables.
- Escribí cada verificación automática nueva (regla de lint, script, mensaje de una aserción) para quien la va a corregir, persona o agente, con el formato `ERROR: <qué falló> POR QUÉ: <por qué importa> CÓMO: <cómo arreglarlo>`, y el archivo, la línea o el comando concreto.
- `bun install` habilita el hook `pre-push` de `.githooks` (script `prepare`). El hook exige un checkout limpio en el commit que se sube y corre `bun run check:pre-push`: tamaño de `.data`, tipos, lint y tests. No lo saltees con `--no-verify`.

### Diseño y rendimiento de las pruebas

- Agrupá los casos de un mismo comportamiento en una suite y verificá resultados observables. Elegí el entorno según lo que usa el código, incluidas sus dependencias. El entorno por defecto no incluye DOM. Declarale `// @vitest-environment jsdom` al archivo que renderiza componentes o usa APIs del navegador.
- Mantené cada archivo independiente del estado de otros tests y preservá el aislamiento entre archivos al paralelizar. Si la prueba verifica un comportamiento propio del runtime Node, ejecutá esa operación en un proceso Node real.
- Aislá HTTP en el borde de transporte y hacé que una solicitud sin handler falle. Conservá los handlers reales cuando sean parte del contrato que probás. Para React, esperá el resultado con Testing Library y sincronizá las actualizaciones con `act` cuando corresponda. Si el tiempo es parte del contrato, usá un reloj controlado y adelantá los temporizadores de forma explícita.
- Al cambiar el runner, los filtros, el aislamiento o los shards, medí antes y después en condiciones equivalentes. Compará el inventario de archivos y casos, incluidas las omisiones existentes, y verificá que los shards cubran cada archivo exactamente una vez. Conservá las aserciones y reportá los fallos preexistentes.

### Jerarquía de validación

Cada nivel detecta errores que el anterior no ve: las pruebas aisladas no muestran una interfaz que no coincide entre dos piezas, un estado que no llega a la pantalla, un recurso que no se libera, una diferencia del build real ni un error del servidor que no llega a la interfaz.

1. Pruebas chicas: dominio, casos de uso con puertos de prueba y componentes con el runner de Bun. Siempre deben pasar.
2. Integración: adaptadores contra sus dependencias reales o desechables (una rama de Neon, un bucket de prueba). Obligatorias cuando el cambio toca `src/adapters` o `src/server`.
3. Recorridos end-to-end con Playwright contra el build: obligatorios cuando el cambio cruza componentes, por ejemplo una pantalla y la función de servidor o la base que la respalda, una sesión o un permiso. Ejecutá `bun run test:ui` para desarrollo y `bun run test:preview` después de `bun run build` para el Worker empaquetado. Cada flujo que cruce la interfaz y el servidor suma su recorrido.

- Cuando el cambio cruza capas, repasá los seis tipos de defecto de frontera de `docs/defectos-de-frontera.md` (desajuste de interfaz, propagación de estado, ciclo de vida de recursos, dependencia del entorno, permisos en el build empaquetado y propagación de errores a la interfaz) y sumá el recorrido o la verificación que falte.
- Saltear un nivel obligatorio deja la tarea sin terminar. Si no se puede correr, informalo como pendiente con el motivo.
- Una prueba de componente que reemplaza la respuesta del servidor no prueba el contrato entre la pantalla y el servidor: ese contrato lo cubre un e2e o una prueba de integración.

## Promoción de hallazgos de revisión

Cada tipo de error nuevo que encuentra una revisión (Codex, Claude, una persona o el propio agente al revisar) se convierte en una verificación automatizada, además de corregirse. Así la próxima vez lo detecta la máquina y no la revisión.

- **Cuándo es un tipo nuevo.** El hallazgo describe una clase de error que puede repetirse en otro lugar (un patrón de código, un contrato entre piezas, una convención de `AGENTS.md`) y ninguna entrada de `docs/review-findings.json` lo cubre en su `errorType`. Si ya hay una entrada, sumá la ocurrencia; si su verificación no lo detectó, la verificación tiene una brecha y ampliarla es parte del arreglo. No se promueven las preferencias de redacción ni los errores que dependen de un único dato.
- **Qué verificación elegir.** La más barata que lo detecte siempre:
  1. Regla de lint en `scripts/lint/harness-rules.js` cuando el error se reconoce en la forma del código (un import, una llamada, un parámetro, la estructura de una prueba). Cada regla trae su mensaje (qué, por qué, cómo) y una muestra con el error y otra corregida.
  2. Prueba de regresión en la suite de Bun cuando el error vive en la lógica de un módulo o de un componente.
  3. Recorrido e2e cuando el error aparece entre componentes (ver «Jerarquía de validación»).
  4. Chequeo de script en CI cuando el error es del repositorio: archivos, configuración, migraciones o dependencias.
- **Tiene que fallar sin el arreglo.** Antes de cerrar, comprobá que la verificación falla con el código anterior: revertí el arreglo en tu copia y corré la prueba, o dejá que el control lintee la muestra con el error.
- **Código que ya tenía el error.** Una regla de lint nueva puede encontrar casos anteriores. Registralos con `bun lint --suppress-rule review-findings/<id>` en `eslint-suppressions.json` para que la regla bloquee solo los nuevos, y no sumes ahí errores de código que estás escribiendo. Al corregir uno de esos casos, ejecutá `bun lint --prune-suppressions` y commiteá el archivo.
- **Registro.** Agregá o actualizá la entrada en `docs/review-findings.json` en el mismo cambio que el arreglo: `id`, `errorType`, `occurrences` (el enlace al comentario de la revisión, o `own review` si salió de la revisión propia, y su instante UTC en `at`), `promotedAt` (el instante en que la verificación llegó a main o el del commit que la agrega; no se mueve a una fecha posterior: cada ampliación posterior va en `extendedAt`, y el control falla si `promotedAt` pasa a una fecha posterior a la de `origin/main`) y `verifications` (la regla, o el archivo y el nombre de la prueba). Si todavía no se puede automatizar, explicá el motivo en `pending`; una entrada sin verificación ni motivo no pasa el control.
- **Cierre del hilo.** La respuesta al comentario de la revisión nombra la verificación que se agregó.
- **Frecuencia.** `bun run report:review-findings` compara cuántas veces apareció cada tipo antes y después de su promoción. Si un tipo ya promovido vuelve a aparecer, sumá la ocurrencia: el control avisa y la verificación tiene que ampliarse para detectarlo.
- **Control.** `bun run check:review-findings` valida el registro, comprueba que cada regla marque su muestra y no la corrección, y busca los errores promovidos en todo el código. Corre en CI en cada push y pull request, incluidos los commits que agrega un revisor automático.

## Commits y pull requests

- Autorización establecida por el usuario: al terminar un cambio pedido, commiteá, pusheá y abrí el PR sin preguntar. Gestionalo con el loop de Codex (`codex-autofix-loop`) hasta mergearlo con la review limpia y la CI en verde.
- Si el PR trae migraciones de base de datos, aplicalas en producción después del merge: tomá antes un snapshot de Neon y verificá después con consultas de solo lectura.
