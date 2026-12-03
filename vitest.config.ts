import { defineConfig } from "vitest/config"

/**
 * Tres proyectos de Vitest, uno por tipo de prueba, para que cada archivo pague solo el entorno que usa:
 *
 * - `tools`: las pruebas de `scripts/`, en node. Lanzan procesos reales (`bun`, `bun lint`), así que llevan
 *   timeouts propios: un `bun lint` en frío tarda ~4,5 s y, con los demás archivos corriendo a la vez, un
 *   `beforeAll` que lintea muestras pasaba el límite de 10 s por defecto de los hooks.
 * - `logic`: la lógica pura de `src` (`*.test.ts`), en node y sin aislar archivos (`isolate: false` reutiliza el
 *   worker). Es seguro mientras esos archivos no compartan estado de módulo, temporizadores ni el DOM; un
 *   archivo que los necesite va como `*.test.tsx` en `components`.
 * - `components`: la interfaz (`*.test.tsx`), en jsdom y aislada.
 *
 * El pool queda en `forks`, el default: cada archivo muere con su worker y un temporizador que sobrevive a un
 * archivo no rompe al siguiente.
 */
export default defineConfig({
  define: { __LOCAL_DEV_SERVER__: false },
  test: {
    pool: "forks",
    projects: [
      {
        extends: true,
        test: {
          name: "tools",
          environment: "node",
          include: ["scripts/**/*.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: "logic",
          environment: "node",
          include: ["src/**/*.test.ts"],
          isolate: false,
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          include: ["src/**/*.test.tsx"],
        },
      },
    ],
  },
})
