import { createKnipConfig } from "@golfo/lint/knip"

export default createKnipConfig({
  // shadcn instala componentes que importan UI SDK sin declarar el runtime ni su peer.
  ignoreDependencies: ["@ui-sdk/core", "@ui-sdk/react"],
})
