"use client"

import { useEffect } from "react"

/** Limitá el registro al build para no interferir con el servidor de desarrollo. */
export function InstallApp() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("InstallApp: no se pudo registrar /sw.js", {
          type: error instanceof Error ? error.name : "unknown",
        })
      })
    }
  }, [])
  return null
}
