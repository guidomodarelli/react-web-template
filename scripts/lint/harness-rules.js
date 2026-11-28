// Reglas de lint que nacen de hallazgos de revisión y de los límites de la arquitectura hexagonal.
// Cada hallazgo promovido a lint tiene su regla `review-findings/<id>` y su entrada en docs/review-findings.json;
// scripts/check-review-findings.ts comprueba que ambos coincidan y que cada regla marque su muestra.

/** Nombre del plugin local: las reglas se activan como `review-findings/<id>`. */
export const REVIEW_FINDINGS_PLUGIN = "review-findings"

const TEST_FILES = ["**/*.test.{ts,tsx}"]
const SOURCE_FILES = ["src/**/*.{ts,tsx}", "scripts/**/*.ts"]
const TEST_FUNCTIONS = new Set(["it", "test"])
const LOOP_OR_BRANCH =
  ":matches(IfStatement, SwitchStatement, ForStatement, ForOfStatement, ForInStatement, WhileStatement, DoWhileStatement, CallExpression[callee.property.name='forEach'])"
/**
 * Nombre que encabeza la cadena de una llamada: `it` en `it(...)`, `it.only(...)`, `it.concurrent.each([...])(...)`
 * o `it.skipIf(condición)(...)`. Una cadena con `describe` (`test.describe`, de Playwright) no es una prueba.
 * @param {any} callee
 */
const calleeRoot = (callee) => {
  let current = callee
  while (
    current.type === "CallExpression" ||
    current.type === "MemberExpression"
  ) {
    if (current.type === "CallExpression") current = current.callee
    else if (
      current.property.type === "Identifier" &&
      current.property.name === "describe"
    )
      return undefined
    else current = current.object
  }
  return current.type === "Identifier" ? current.name : undefined
}

/**
 * Si el nodo está dentro de la función de una prueba, con cualquier modificador encadenado o condicional de `it` o
 * `test`. `describe` queda afuera: un bucle ahí que genera pruebas es la forma recomendada de parametrizarlas.
 * @param {any} node
 */
const insideTestCallback = (node) => {
  for (let current = node; current.parent; current = current.parent) {
    const isFunction =
      current.type === "ArrowFunctionExpression" ||
      current.type === "FunctionExpression"
    const call = current.parent
    if (
      isFunction &&
      call.type === "CallExpression" &&
      call.arguments.includes(current) &&
      TEST_FUNCTIONS.has(calleeRoot(call.callee) ?? "")
    )
      return true
  }
  return false
}

const BOUNDARY_RULE = "typescript/no-restricted-imports"
// bun lint reporta la regla con el nombre de typescript-eslint.
const REPORTED_BOUNDARY_RULE = "@typescript-eslint/no-restricted-imports"

/**
 * Arma el mensaje que lee quien corrige, persona o agente: qué falló, por qué importa y cómo arreglarlo.
 * @param {string} checkId Identificador del hallazgo o del límite.
 * @param {{ what: string, why: string, fix: string }} message
 */
const agentMessage = (checkId, { what, why, fix }) =>
  `ERROR: [${checkId}] ${what} POR QUÉ: ${why} CÓMO: ${fix} (Ver «Promoción de hallazgos de revisión» en AGENTS.md)`

/**
 * Hallazgos de revisión convertidos en reglas de lint. Cada uno trae una muestra que debe marcarse (`violating`) y su
 * corrección, que no (`compliant`): el control de hallazgos lintea ambas en cada ejecución para probar que la regla
 * falla sin el arreglo y no castiga la corrección.
 */
export const REVIEW_FINDING_RULES = [
  {
    id: "test-body-logic",
    files: TEST_FILES,
    selectors: [LOOP_OR_BRANCH],
    when: insideTestCallback,
    message: {
      what: "la prueba tiene un bucle o una condición dentro de su cuerpo.",
      why: "si falla un caso no corren los siguientes y cada ejecución puede comprobar algo distinto.",
      fix: "generá un test por caso con it.each y llevá la preparación compartida a un helper fuera del cuerpo.",
    },
    sample: {
      file: "src/sample.test.ts",
      violating:
        'import { expect, it } from "vitest"\nit("suma", () => {\n  for (const value of [1, 2]) expect(value + 0).toBe(value)\n})\n',
      compliant:
        'import { expect, it } from "vitest"\nit.each([1, 2])("suma %i", (value) => {\n  expect(value + 0).toBe(value)\n})\n',
    },
  },
  {
    id: "date-parse-without-temporal",
    files: SOURCE_FILES,
    selectors: [
      "CallExpression[callee.object.name='Date'][callee.property.name='parse']",
    ],
    message: {
      what: "Date.parse convierte una fecha o un horario con la API Date.",
      why: "AGENTS.md pide Temporal: Date.parse mezcla fechas de calendario con instantes y depende de la zona del proceso.",
      fix: "usá Temporal.PlainDate para fechas sin hora o Temporal.Instant para instantes, o compará el texto ISO YYYY-MM-DD cuando solo ordenás fechas.",
    },
    sample: {
      file: "src/sample.ts",
      violating: 'export const day = Date.parse("2026-11-28")\n',
      compliant:
        'export const sorted = ["2026-11-28", "2026-11-01"].sort((left, right) => left.localeCompare(right))\n',
    },
  },
  {
    id: "temporary-files-outside-data",
    files: ["scripts/**/*.ts", "**/*.test.{ts,tsx}"],
    selectors: [
      "ImportSpecifier[imported.name='tmpdir']",
      "MemberExpression[object.name='os'][property.name='tmpdir']",
    ],
    message: {
      what: "el código crea archivos temporales en el directorio temporal del sistema.",
      why: "AGENTS.md pide los temporales en .data/tmp/<tarea>, con su PID dueño, para que data:clean los recupere si la corrida se corta.",
      fix: 'usá createTemporaryDataDirectory("<tarea>-") de scripts/data-storage.ts y borrá la carpeta al terminar.',
    },
    sample: {
      file: "scripts/sample.ts",
      violating:
        'import { tmpdir } from "node:os"\nexport const directory = tmpdir()\n',
      compliant:
        'import { createTemporaryDataDirectory } from "./data-storage"\nexport const directory = await createTemporaryDataDirectory("sample-")\n',
    },
  },
  {
    id: "boolean-mode-parameter",
    files: SOURCE_FILES,
    selectors: [
      "FunctionDeclaration[params.length>1] > Identifier[typeAnnotation.typeAnnotation.type='TSBooleanKeyword']",
      "VariableDeclarator > ArrowFunctionExpression[params.length>1] > Identifier[typeAnnotation.typeAnnotation.type='TSBooleanKeyword']",
      ":function > AssignmentPattern[right.type='Literal'][right.raw=/^(true|false)$/]",
    ],
    message: {
      what: "la función recibe un parámetro booleano que elige su comportamiento.",
      why: "en la llamada `fn(a, true)` no se sabe qué significa el true y cada bandera duplica combinaciones.",
      fix: "reemplazalo por un string con nombre (`type Scope = 'all' | 'active'`) o por un objeto de opciones, y actualizá todas las llamadas.",
    },
    sample: {
      file: "src/sample.ts",
      violating:
        'export function labels(view: string, compact: boolean) {\n  return compact ? view : ""\n}\n',
      compliant:
        'export function labels(view: "full" | "compact") {\n  return view\n}\n',
    },
  },
]

/** @param {(typeof REVIEW_FINDING_RULES)[number]} definition */
const selectorRule = (definition) => ({
  meta: {
    type: "problem",
    docs: { description: definition.message.what },
    messages: { found: agentMessage(definition.id, definition.message) },
    schema: [],
  },
  create: (context) =>
    Object.fromEntries(
      definition.selectors.map((selector) => [
        selector,
        (node) => {
          if (!definition.when || definition.when(node))
            context.report({ node, messageId: "found" })
        },
      ]),
    ),
})

const reviewFindingsPlugin = {
  meta: { name: REVIEW_FINDINGS_PLUGIN },
  rules: Object.fromEntries(
    REVIEW_FINDING_RULES.map((definition) => [
      definition.id,
      selectorRule(definition),
    ]),
  ),
}

const reviewFindingsConfig = REVIEW_FINDING_RULES.map((definition) => ({
  files: definition.files,
  plugins: { [REVIEW_FINDINGS_PLUGIN]: reviewFindingsPlugin },
  rules: { [`${REVIEW_FINDINGS_PLUGIN}/${definition.id}`]: "error" },
}))

const PROVIDER_PACKAGES = [
  "drizzle-orm",
  "drizzle-orm/*",
  "@neondatabase/*",
  "better-auth",
  "better-auth/*",
  "files-sdk",
  "files-sdk/*",
  "cloudflare:*",
]
const FRAMEWORK_PACKAGES = ["@tanstack/*", "react", "react-dom"]
const OUTER_LAYERS = ["adapters", "server", "routes", "components"]
/** Importaciones de una capa, por el alias `@/` o por una ruta relativa. */
const layerImports = (layers) =>
  layers.flatMap((layer) => [
    `@/${layer}`,
    `@/${layer}/*`,
    `**/${layer}`,
    `**/${layer}/**`,
  ])

const domainPattern = {
  group: [
    ...layerImports(["application", ...OUTER_LAYERS]),
    ...FRAMEWORK_PACKAGES,
    ...PROVIDER_PACKAGES,
  ],
  message: agentMessage("domain-imports-outer-layer", {
    what: "src/domain importa un caso de uso, un adaptador, el servidor, la interfaz o un framework.",
    why: "las dependencias apuntan hacia el dominio (docs/architecture.md); si el dominio depende de afuera, no se puede probar ni reutilizar solo.",
    fix: "mové la regla al dominio y recibí lo que venga de afuera como dato, o declará un puerto en src/application.",
  }),
}
const applicationPattern = {
  group: [...layerImports(OUTER_LAYERS), ...PROVIDER_PACKAGES],
  message: agentMessage("application-imports-adapter", {
    what: "un caso de uso importa un adaptador, el servidor, la interfaz o un proveedor concreto.",
    why: "los casos de uso dependen de puertos; el adaptador concreto se elige en src/server al componer la solicitud.",
    fix: "declará un puerto en src/application, implementalo en src/adapters/outbound y pasalo desde src/server.",
  }),
}
const componentsPattern = {
  group: layerImports(["server", "adapters"]),
  allowTypeImports: true,
  message: agentMessage("components-import-server", {
    what: "un componente importa código del servidor o de un adaptador.",
    why: "los componentes viajan al navegador y ese código usa secretos, bindings o proveedores del servidor.",
    fix: "pedí los datos con una función de servidor o una ruta, y de esas capas importá solo tipos (`import type`).",
  }),
}

// Límites de docs/architecture.md, verificados desde el primer archivo de cada capa.
const boundaryConfig = [
  {
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: { [BOUNDARY_RULE]: ["error", { patterns: [domainPattern] }] },
  },
  {
    files: ["src/application/**/*.{ts,tsx}"],
    rules: { [BOUNDARY_RULE]: ["error", { patterns: [applicationPattern] }] },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: { [BOUNDARY_RULE]: ["error", { patterns: [componentsPattern] }] },
  },
]

/**
 * Muestras de cada regla del harness: `violating` debe reportar `rule` y `compliant` no. Cubren los hallazgos de
 * revisión y los límites entre capas.
 */
export const HARNESS_RULE_SAMPLES = [
  ...REVIEW_FINDING_RULES.map(({ id, sample }) => ({
    id,
    rule: `${REVIEW_FINDINGS_PLUGIN}/${id}`,
    ...sample,
  })),
  {
    id: "domain-imports-outer-layer",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/domain/sample.ts",
    violating:
      'import { database } from "../adapters/outbound/database"\nexport { database }\n',
    compliant: 'import { total } from "./invoice"\nexport { total }\n',
  },
  {
    id: "application-imports-adapter",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/application/sample.ts",
    violating:
      'import { drizzle } from "drizzle-orm/neon-http"\nexport { drizzle }\n',
    compliant: 'import { total } from "../domain/invoice"\nexport { total }\n',
  },
  {
    id: "components-import-server",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/components/sample.tsx",
    violating:
      'import { storage } from "@/server/storage"\nexport { storage }\n',
    compliant:
      'import type { Storage } from "@/server/storage"\nexport type { Storage }\n',
  },
  // La raíz de la capa (un barrel o su index) también es la capa: sin estas muestras, un patrón que exige `/`
  // después del nombre la dejaba pasar (hallazgo `layer-boundary-root-bypass`).
  {
    id: "components-import-server-root",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/components/sample.tsx",
    violating: 'import { storage } from "@/server"\nexport { storage }\n',
    compliant:
      'import type { Storage } from "@/server"\nexport type { Storage }\n',
  },
  {
    id: "domain-imports-outer-layer-root",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/domain/sample.ts",
    violating: 'import { database } from "../adapters"\nexport { database }\n',
    compliant: 'import { total } from "./invoice"\nexport { total }\n',
  },
  // Un módulo .tsx de una capa también es la capa (hallazgo `layer-boundary-extension-gap`).
  {
    id: "domain-imports-outer-layer-tsx",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/domain/sample.tsx",
    violating:
      'import { database } from "../adapters/outbound/database"\nexport { database }\n',
    compliant: 'import { total } from "./invoice"\nexport { total }\n',
  },
  {
    id: "application-imports-adapter-tsx",
    rule: REPORTED_BOUNDARY_RULE,
    file: "src/application/sample.tsx",
    violating:
      'import { drizzle } from "drizzle-orm/neon-http"\nexport { drizzle }\n',
    compliant: 'import { total } from "../domain/invoice"\nexport { total }\n',
  },
  // Las pruebas con modificadores encadenados o condicionales también son pruebas (hallazgo `test-call-forms-gap`).
  {
    id: "test-body-logic-chained",
    rule: `${REVIEW_FINDINGS_PLUGIN}/test-body-logic`,
    file: "src/sample.test.ts",
    violating:
      'import { expect, it } from "vitest"\nit.concurrent.each([1])("suma %i", (value) => {\n  for (const item of [value]) expect(item).toBe(1)\n})\n',
    compliant:
      'import { expect, it } from "vitest"\nit.concurrent.each([1])("suma %i", (value) => {\n  expect(value).toBe(1)\n})\n',
  },
  {
    id: "test-body-logic-conditional",
    rule: `${REVIEW_FINDINGS_PLUGIN}/test-body-logic`,
    file: "src/sample.test.ts",
    violating:
      'import { expect, it } from "vitest"\nit.skipIf(false)("suma", () => {\n  if (Number.isFinite(1)) expect(1).toBe(1)\n})\n',
    compliant:
      'import { expect, it } from "vitest"\nit.skipIf(false)("suma", () => {\n  expect(1).toBe(1)\n})\n',
  },
  {
    id: "test-body-logic-describe-loop",
    rule: `${REVIEW_FINDINGS_PLUGIN}/test-body-logic`,
    file: "src/sample.test.ts",
    violating:
      'import { describe, expect, it } from "vitest"\ndescribe.each([1])("caso %i", (value) => {\n  it("suma", () => {\n    if (value) expect(value).toBe(1)\n  })\n})\n',
    compliant:
      'import { describe, expect, it } from "vitest"\ndescribe("casos", () => {\n  for (const value of [1]) it("suma", () => expect(value).toBe(1))\n})\n',
  },
]

/** Configuración que suma eslint.config.js y que corre sola en CI (scripts/check-review-findings.ts). */
export const harnessLintConfig = [...reviewFindingsConfig, ...boundaryConfig]
