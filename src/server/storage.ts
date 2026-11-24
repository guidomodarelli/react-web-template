import { env } from "cloudflare:workers"
import { Files } from "files-sdk"
import { r2 } from "files-sdk/r2"

export function getStorage() {
  return new Files({ adapter: r2({ binding: env.UPLOADS }) })
}
