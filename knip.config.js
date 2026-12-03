import { createKnipConfig } from "@golfo/lint/knip"

/**
 * Configuración de knip (`golfo-lint unused`) sobre los valores compartidos de @golfo/lint, que ya aceptan los
 * módulos del runtime de Cloudflare Workers, los subcomandos de Bun y las partes sin uso de los componentes de ReUI.
 *
 * - `scripts/deploy-cloudflare.ts`: knip sigue el `bun run deploy:staging` que lanza su test hasta el script
 *   `bun scripts/deploy-cloudflare.ts` y resuelve esa ruta desde la carpeta del test, no desde la raíz donde corre.
 */
export default createKnipConfig({
  ignoreUnresolved: ["scripts/deploy-cloudflare.ts"],
})
