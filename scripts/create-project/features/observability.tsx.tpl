"use client"

import { useEffect } from "react"

/** Emite solo tipo y ubicación numérica. La URL y el mensaje pueden contener datos privados. */
export function Observability() {
  useEffect(() => {
    function runtimeError(event: ErrorEvent) {
      console.error("Observability: error de ejecución", {
        line: event.lineno,
        column: event.colno,
      })
    }
    function rejectedPromise() {
      console.error("Observability: promesa rechazada sin gestionar")
    }
    window.addEventListener("error", runtimeError)
    window.addEventListener("unhandledrejection", rejectedPromise)
    return () => {
      window.removeEventListener("error", runtimeError)
      window.removeEventListener("unhandledrejection", rejectedPromise)
    }
  }, [])
  return null
}
