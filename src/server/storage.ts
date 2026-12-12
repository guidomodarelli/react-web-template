import { getCloudflareContext } from "@opennextjs/cloudflare"
import { Files } from "files-sdk"
import { r2 } from "files-sdk/r2"

/** Resuelve el binding de R2 dentro de la solicitud actual de OpenNext. */
export function getStorage() {
  const { env } = getCloudflareContext()
  return new Files({ adapter: r2({ binding: env.UPLOADS }) })
}
