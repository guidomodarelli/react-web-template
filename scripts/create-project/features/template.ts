import { readFileSync } from "node:fs"

/** Lee recursos versionados del generador, sin resolver rutas desde el proyecto de destino. */
export function template(name: string) {
  return readFileSync(new URL(`./${name}.tpl`, import.meta.url), "utf8")
}
