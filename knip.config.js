import { createKnipConfig } from "@golfo/lint/knip"

/**
 * Configuración de knip (`golfo-lint unused`) sobre los valores compartidos de @golfo/lint.
 *
 * - `cloudflare`: `cloudflare:workers` es un módulo del runtime de Workers, no un paquete de npm; lo pone la
 *   plataforma al ejecutar el Worker.
 * - `lint` y `fmt`: son subcomandos de Bun (`bun lint`, `bun fmt`), no binarios que haya que instalar.
 * - Los componentes de `src/components/ui` vienen de ReUI con todas sus partes exportadas (por ejemplo
 *   `AlertDescription`), para que las páginas las usen a medida que las necesitan.
 * - `scripts/deploy-cloudflare.ts`: knip sigue el `bun run deploy:staging` que lanza su test hasta el script
 *   `bun scripts/deploy-cloudflare.ts` y resuelve esa ruta desde la carpeta del test, no desde la raíz donde corre.
 */
export default createKnipConfig({
  ignoreDependencies: ["cloudflare"],
  ignoreBinaries: ["lint", "fmt"],
  ignoreIssues: { "src/components/ui/**": ["exports"] },
  ignoreUnresolved: ["scripts/deploy-cloudflare.ts"],
})
