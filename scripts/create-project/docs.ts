import { frameworkName, targetName } from "./base"
import type { ProjectOptions } from "./contract"
import { featureInstructions } from "./features"

/** Entrega instrucciones para la combinación generada sin arrastrar la demo de la plantilla. */
export function projectDocs(options: ProjectOptions) {
  const framework = frameworkName(options)
  const routes = options.framework === "tanstack" ? "src/routes" : "src/app"
  const deploy =
    options.target === "cloudflare"
      ? "Revisá el nombre del Worker en `wrangler.jsonc` e iniciá sesión con `bun x wrangler login`. El despliegue publica el Worker en esa cuenta."
      : "Al desplegar, Vercel CLI te pide iniciar sesión y vincular el proyecto. Se crea una vista previa."
  const readme = `# ${options.name}

${framework} · React Compiler · Tailwind CSS · ReUI (UI SDK de Vercel, Nova) · ${targetName(options)}

## Desarrollo

Usá una versión de Node compatible con \`package.json\` y el Bun de \`.bun-version\`. Ejecutá \`bun install\`, guardá \`bun.lock\` en Git para CI y arrancá con \`bun dev\`.

La portada está en \`src/components/home.tsx\` y las rutas en \`${routes}/\`. Para instalar un componente usá \`bun run shadcn add @reui/<nombre>\`. Los bloques Pro requieren el [registro autenticado](https://reui.io/docs/registry#paid-blocks-and-icons) y \`REUI_LICENSE_KEY\` en \`.env.local\`.
Cambiale el título y la descripción al sitio antes de publicarlo. Revisá \`public/robots.txt\` y agregá un sitemap con las URLs públicas cuando definas el dominio.

## Validación y publicación

Ejecutá \`bun run check\` para generar los tipos y verificarlos con \`tsrs --fast\`. Es un alias de \`bun run check:types\`. Si las rutas y los bindings no cambiaron, podés repetir solo la comprobación con \`bun run check:tsrs\`. El linter usa la API de TypeScript 6.

Completá la validación con \`bun run lint\`, \`bun run test\` y \`bun run build\`. Probá el resultado con \`bun run preview\`.

${deploy} Usá \`bun run deploy\` solo cuando quieras publicar.

${featureInstructions(options)}`
  return {
    "README.md": readme.trimEnd() + "\n",
    "AGENTS.md": `# Instrucciones del proyecto

- Antes de responder o implementar cada pedido, aplicá \`golfo-kit:kiss\`. Comprobá si lo que ya existe resuelve la necesidad actual. Si detectás sobreingeniería, avisá antes de construir y proponé una alternativa concreta. Explicá qué trabajo ahorra y qué se pierde. Usala si cumple el objetivo y respeta las decisiones explícitas del usuario.
- Si el pedido afecta una pantalla o interacción, aplicá también \`golfo-frontend:ui-simplification\`. Compará los pasos de la tarea habitual y evitá agregar controles o pantallas innecesarios. Conservá datos, accesibilidad, permisos y validaciones.
- Cargá cada skill aplicable una vez por contexto. Si falta, avisá y seguí estos criterios con las herramientas disponibles.

- Usá ${framework} con React y TypeScript. Las rutas van en \`${routes}/\`. Conservá React Compiler ${options.framework === "tanstack" ? "con Oxc nativo" : "con la integración de Next.js"}.
- Usá componentes compartidos con ReUI (UI SDK de Vercel, Nova), Tailwind y \`cnfast\`. Verificá los flujos en escritorio y móvil, con teclado y nombres accesibles.
- Mantené el dominio en \`src/domain\`, los casos de uso en \`src/application\`, los adaptadores en \`src/adapters\` y la composición de servidor en \`src/server\`. Validá datos externos con Zod y permisos en el servidor.
- Agregá pruebas de comportamiento por cada cambio. Ejecutá \`bun run check\`, \`bun run lint\`, \`bun run test\` y \`bun run build\`. No publiques sin autorización.
`,
  }
}
