// Límites entre capas como reglas de lint propias, con un solo criterio para todas las formas de depender de otro
// módulo: `import`, `import type`, `import("…").Tipo`, `export … from`, `export * from`, `import()` y `require()`. Las rutas relativas
// se resuelven desde el archivo que importa, a cualquier profundidad. Cada límite genera también sus muestras con el
// error, una por destino, ubicación, forma de importar y extensión, así un hueco nuevo falla en
// `bun run check:review-findings` (hallazgo `layer-boundary-gap`).
import { posix } from "node:path"

/** Extensiones de los módulos de una capa que el lint lee. */
export const LAYER_EXTENSIONS = ["ts", "tsx", "js", "jsx", "mts", "cts"]
const TYPED_EXTENSIONS = new Set(["ts", "tsx", "mts", "cts"])

/**
 * @typedef {{ kind: "layer", name: string }
 *   | { kind: "package", name: string }
 *   | { kind: "suffix", pattern: RegExp, examples: string[] }} BoundaryTarget
 * @typedef {{
 *   id: string,
 *   layer: string,
 *   targets: BoundaryTarget[],
 *   allowTypeImports: boolean,
 *   aliasPrefix?: string,
 *   allowedDirectories?: string[],
 *   message: string,
 * }} LayerBoundary
 */

/** Carpeta de una capa vecina (`src/server`) a partir de la carpeta de la capa que importa (`src/domain`). */
const siblingLayer = (layer, name) => posix.join(posix.dirname(layer), name)

/**
 * Ruta del módulo importado relativa a la raíz del proyecto, o `undefined` si es un paquete. Resuelve el alias
 * (`@/server/storage`) y las rutas relativas desde el archivo que importa (`../../server/storage.ts`).
 */
const resolveSource = (source, filename, boundary) => {
  if (
    boundary.aliasPrefix !== undefined &&
    source.startsWith(boundary.aliasPrefix)
  )
    return posix.join(
      posix.dirname(boundary.layer),
      source.slice(boundary.aliasPrefix.length),
    )
  if (!source.startsWith(".")) return undefined
  const file = filename.replaceAll("\\", "/")
  const layerIndex = file.lastIndexOf(`/${boundary.layer}/`)
  if (layerIndex === -1) return undefined
  return posix.normalize(
    posix.join(posix.dirname(file.slice(layerIndex + 1)), source),
  )
}

/**
 * Si el especificador es el paquete o uno de sus subpaths (`react`, `react/jsx-runtime`). `@scope/*` cubre todo
 * el scope y `prefijo:*` todos los módulos del esquema (`cloudflare:workers`).
 */
const pointsToPackage = (source, name) => {
  if (name.endsWith("/*") || name.endsWith(":*"))
    return source.startsWith(name.slice(0, -1))
  return source === name || source.startsWith(`${name}/`)
}

/** @param {BoundaryTarget} target */
const matchesTarget = (target, source, resolved, boundary) => {
  if (target.kind === "package")
    return resolved === undefined && pointsToPackage(source, target.name)
  if (target.kind === "suffix") return target.pattern.test(source)
  const directory = siblingLayer(boundary.layer, target.name)
  return (
    resolved !== undefined &&
    (resolved === directory || resolved.startsWith(`${directory}/`))
  )
}

/** Si la declaración trae solo tipos, que se borran al compilar. */
const typeOnly = (node) =>
  node.importKind === "type" ||
  node.exportKind === "type" ||
  (node.specifiers?.length > 0 &&
    node.specifiers.every(
      (specifier) =>
        specifier.importKind === "type" || specifier.exportKind === "type",
    ))

/** Texto literal del especificador de un `import()` o un `require()`, o `undefined` si se arma en ejecución. */
const literalSource = (node) =>
  node?.type === "Literal" && typeof node.value === "string"
    ? node.value
    : undefined

/** @param {LayerBoundary} boundary */
const boundaryRule = (boundary) => ({
  meta: {
    type: "problem",
    docs: { description: `Límite de ${boundary.layer}` },
    messages: { found: boundary.message },
    schema: [],
  },
  create: (context) => {
    const filename = context.physicalFilename ?? context.filename
    const check = (node, source, typeOnlyImport) => {
      if (source === undefined || (boundary.allowTypeImports && typeOnlyImport))
        return
      const resolved = resolveSource(source, filename, boundary)
      if (
        boundary.targets.some((target) =>
          matchesTarget(target, source, resolved, boundary),
        )
      )
        context.report({ node, messageId: "found", data: { source } })
    }
    return {
      ImportDeclaration: (node) =>
        check(node, node.source.value, typeOnly(node)),
      ExportNamedDeclaration: (node) =>
        check(node, node.source?.value, typeOnly(node)),
      ExportAllDeclaration: (node) =>
        check(node, node.source.value, typeOnly(node)),
      ImportExpression: (node) =>
        check(node, literalSource(node.source), false),
      // `import("…").Tipo` en una anotación: trae solo tipos, como `import type`.
      TSImportType: (node) =>
        check(
          node,
          literalSource(node.source) ?? node.argument?.literal?.value,
          true,
        ),
      CallExpression: (node) => {
        if (node.callee.type === "Identifier" && node.callee.name === "require")
          check(node, literalSource(node.arguments[0]), false)
      },
    }
  },
})

/** Dónde se ubica la muestra: en la raíz de la capa y en una subcarpeta. */
const SAMPLE_LOCATIONS = [
  { name: "root", directory: "", up: "../" },
  { name: "nested", directory: "nested/", up: "../../" },
]

/** Especificadores de ejemplo de un destino desde una ubicación: la raíz y un archivo, por alias y por ruta relativa. */
const targetExamples = (target, aliasPrefix, location) => {
  if (target.kind === "suffix")
    return target.examples.map((example) =>
      example.replace(/^\.\.\//u, location.up),
    )
  if (target.kind === "package") {
    const wildcard = target.name.endsWith("/*") || target.name.endsWith(":*")
    const base = wildcard ? `${target.name.slice(0, -1)}sample` : target.name
    return [base, `${base}/sample`]
  }
  const relative = [
    `${location.up}${target.name}`,
    `${location.up}${target.name}/sample.ts`,
  ]
  return aliasPrefix === undefined
    ? relative
    : [
        `${aliasPrefix}${target.name}`,
        `${aliasPrefix}${target.name}/sample`,
        ...relative,
      ]
}

/** Las formas de depender de un módulo, cada una con el error. */
const IMPORT_FORMS = {
  import: (source) => `import { sample } from "${source}"\nexport { sample }\n`,
  sideEffect: (source) => `import "${source}"\n`,
  export: (source) => `export { sample } from "${source}"\n`,
  exportAll: (source) => `export * from "${source}"\n`,
  dynamic: (source) => `export const load = () => import("${source}")\n`,
  require: (source) => `export const sample = require("${source}")\n`,
}

/** Formas que solo traen tipos: cuentan como dependencia cuando el límite no permite tipos. */
const TYPE_IMPORT_FORMS = {
  typeImport: (source) =>
    `import type { Sample } from "${source}"\nexport type { Sample }\n`,
  typeExport: (source) => `export type { Sample } from "${source}"\n`,
  typeQuery: (source) => `export type Sample = import("${source}").Sample\n`,
}

/** Correcciones que solo traen tipos, para los límites que los permiten: cada una debe pasar. */
const TYPE_ONLY_COMPLIANT = {
  typeImport: TYPE_IMPORT_FORMS.typeImport,
  typeQuery: TYPE_IMPORT_FORMS.typeQuery,
}

/** Identificador legible y único de una muestra, que también nombra su archivo. */
const sampleId = (...parts) =>
  parts
    .join("--")
    .replaceAll("@/", "alias-")
    .replaceAll("../", "up-")
    .replaceAll(/[^a-z0-9-]+/giu, "_")
    .toLowerCase()

/**
 * Muestras de un límite: cada destino, desde la raíz de la capa y desde una subcarpeta, con cada forma de importar en
 * `.ts`, y el primer destino en cada extensión. La corrección importa solo tipos cuando el límite los permite, o un
 * módulo de la misma capa.
 * @param {LayerBoundary} boundary
 * @param {string} rule nombre de la regla con su plugin
 */
export const boundarySamples = (boundary, rule) => {
  const forms = boundary.allowTypeImports
    ? IMPORT_FORMS
    : { ...IMPORT_FORMS, ...TYPE_IMPORT_FORMS }
  const compliantFor = (source, extension) =>
    boundary.allowTypeImports && TYPED_EXTENSIONS.has(extension)
      ? `import type { Sample } from "${source}"\nexport type { Sample }\n`
      : 'import { sample } from "./sample-inside"\nexport { sample }\n'
  /** Cada forma de importar un especificador, desde una ubicación. */
  const sourceSamples = (location, source) =>
    Object.entries(forms).map(([form, write]) => ({
      id: sampleId(boundary.id, location.name, source, form),
      rule,
      file: `${boundary.layer}/${location.directory}sample.ts`,
      violating: write(source),
      compliant: compliantFor(source, "ts"),
    }))
  const formSamples = SAMPLE_LOCATIONS.flatMap((location) =>
    boundary.targets
      .flatMap((target) =>
        targetExamples(target, boundary.aliasPrefix, location),
      )
      .flatMap((source) => sourceSamples(location, source)),
  )
  const [firstSource] = targetExamples(
    boundary.targets[0],
    boundary.aliasPrefix,
    SAMPLE_LOCATIONS[0],
  )
  const extensionSamples = LAYER_EXTENSIONS.map((extension) => ({
    id: sampleId(boundary.id, "extension", extension),
    rule,
    file: `${boundary.layer}/sample.${extension}`,
    violating: IMPORT_FORMS.import(firstSource),
    compliant: compliantFor(firstSource, extension),
  }))
  // Con tipos permitidos, cada forma de traer solo tipos es una corrección que no debe marcarse.
  const typeOnlySamples = boundary.allowTypeImports
    ? Object.entries(TYPE_ONLY_COMPLIANT).map(([form, write]) => ({
        id: sampleId(boundary.id, "type-only", form),
        rule,
        file: `${boundary.layer}/sample.ts`,
        violating: IMPORT_FORMS.import(firstSource),
        compliant: write(firstSource),
      }))
    : []
  return [...formSamples, ...extensionSamples, ...typeOnlySamples]
}

/**
 * Plugin, configuración y muestras de los límites.
 * @param {string} pluginName
 * @param {LayerBoundary[]} boundaries
 */
export const createLayerBoundaries = (pluginName, boundaries) => {
  const plugin = {
    meta: { name: pluginName },
    rules: Object.fromEntries(
      boundaries.map((boundary) => [boundary.id, boundaryRule(boundary)]),
    ),
  }
  return {
    config: boundaries.map((boundary) => ({
      files: [`${boundary.layer}/**/*.{${LAYER_EXTENSIONS.join(",")}}`],
      ...(boundary.allowedDirectories && {
        ignores: boundary.allowedDirectories.map(
          (directory) => `${directory}/**`,
        ),
      }),
      plugins: { [pluginName]: plugin },
      rules: { [`${pluginName}/${boundary.id}`]: "error" },
    })),
    samples: boundaries.flatMap((boundary) =>
      boundarySamples(boundary, `${pluginName}/${boundary.id}`),
    ),
  }
}
