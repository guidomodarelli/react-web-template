import type { Preset, ProjectOptions } from "../contract"
import { template } from "./template"

export const MANIFEST_URL = "/manifest.webmanifest"
export const THEME_COLOR = "#0f766e"
const SHORT_NAME_LIMIT = 12

/** El ícono vectorial conserva su definición en todos los tamaños de instalación. */
export function pwaPreset({ name }: ProjectOptions): Preset {
  const manifest = {
    name,
    short_name: name.slice(0, SHORT_NAME_LIMIT),
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: THEME_COLOR,
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  }
  return {
    files: {
      ["public" + MANIFEST_URL]: JSON.stringify(manifest, null, 2) + "\n",
      "public/icon.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" rx="96" fill="${THEME_COLOR}"/><text x="256" y="360" font-family="sans-serif" font-weight="bold" font-size="288" text-anchor="middle" fill="white">${name[0].toUpperCase()}</text></svg>\n`,
      "public/sw.js": template("sw.js"),
      "src/components/install-app.tsx": template("install-app.tsx"),
    },
  }
}
