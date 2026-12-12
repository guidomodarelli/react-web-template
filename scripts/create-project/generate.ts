import { lstat, mkdir, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { engines, overrides } from "../../package.json"
import { basePreset } from "./base"
import { normalizeOptions, projectPath, type ProjectOptions } from "./contract"
import { projectDocs } from "./docs"
import { featurePreset } from "./features"
import { frameworkPreset } from "./frameworks"

function projectFiles(options: ProjectOptions) {
  const presets = [
    basePreset(options),
    frameworkPreset(options),
    featurePreset(options),
  ]
  const merge = (field: "scripts" | "dependencies" | "devDependencies") =>
    Object.fromEntries(
      presets.flatMap((preset) => Object.entries(preset[field] ?? {})),
    )
  const manifest = {
    name: options.name,
    private: true,
    type: "module",
    scripts: merge("scripts"),
    dependencies: merge("dependencies"),
    devDependencies: merge("devDependencies"),
    overrides,
    engines,
  }
  const files: Record<string, string> = {
    "package.json": JSON.stringify(manifest, null, 2) + "\n",
    ...projectDocs(options),
  }
  for (const preset of presets) {
    for (const [path, contents] of Object.entries(preset.files)) {
      if (Object.hasOwn(files, path) || path.split(/[\\/]/u).includes(".."))
        throw new Error(
          `No se puede generar ${path}. Revisá las rutas duplicadas o externas de los módulos.`,
        )
      files[path] = contents
    }
  }
  return files
}

function existingDestination(destination: string, cause?: unknown) {
  return Object.assign(
    new Error(`Ya existe ${destination}. Elegí otro --name o --output-dir.`, {
      cause,
    }),
    { code: "EEXIST" },
  )
}

/** Permite comprobar el plan sin crear directorios, incluso con enlaces simbólicos rotos. */
export async function checkDestination(options: ProjectOptions) {
  const destination = projectPath(options)
  const parent = dirname(destination)
  const info = await stat(parent).catch((error: unknown) => {
    throw new Error(
      `No se pudo acceder a ${parent}. Revisá --output-dir y sus permisos.`,
      { cause: error },
    )
  })
  if (!info.isDirectory())
    throw new Error(
      `Usá un directorio como --output-dir. ${parent} es un archivo.`,
    )
  try {
    await lstat(destination)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return
    throw error
  }
  throw existingDestination(destination)
}

/** Reserva el destino en exclusiva. Solo revierte una creación propia e incompleta. */
export async function createProject(
  input: ProjectOptions,
  signal?: AbortSignal,
): Promise<string> {
  const options = normalizeOptions(input)
  const destination = projectPath(options)
  await checkDestination(options)
  const files = projectFiles(options)
  signal?.throwIfAborted()
  try {
    await mkdir(destination)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw existingDestination(destination, error)
    throw new Error(
      `No se pudo crear ${destination}. Revisá los permisos de --output-dir.`,
      { cause: error },
    )
  }
  try {
    for (const [path, contents] of Object.entries(files)) {
      signal?.throwIfAborted()
      const file = join(destination, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, contents, { flag: "wx", signal })
    }
    signal?.throwIfAborted()
    return destination
  } catch (error) {
    await rm(destination, { recursive: true })
    signal?.throwIfAborted()
    throw new Error(
      `No se pudo escribir el proyecto en ${destination}. Revisá los permisos y el espacio disponible.`,
      { cause: error },
    )
  }
}
