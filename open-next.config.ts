import { defineCloudflareConfig } from "@opennextjs/cloudflare"

// El comando por defecto volvería a invocar el build de OpenNext.
export default { ...defineCloudflareConfig(), buildCommand: "next build" }
