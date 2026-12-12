"use client"

import { useEffect } from "react"
import { PageMessage } from "@/components/page-message"
import "../styles.css"

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  useEffect(() => {
    console.error("GlobalError: root layout render failed", error)
  }, [error])

  return (
    <html lang="es">
      <body>
        <PageMessage title="No se pudo cargar la página">
          <button
            type="button"
            className="rounded-lg bg-teal-800 px-5 py-2 text-white"
            onClick={retry}
          >
            <span aria-hidden="true">↻ </span>Volver a intentar
          </button>
        </PageMessage>
      </body>
    </html>
  )
}
