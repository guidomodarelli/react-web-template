import { createKnipConfig } from "@golfo/lint/knip"

export default createKnipConfig({
  // shadcn puede instalar componentes que importan UI SDK y Lucide sin declarar esas dependencias.
  ignoreDependencies: ["@ui-sdk/core", "@ui-sdk/react", "lucide-react"],
})
