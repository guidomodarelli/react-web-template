import type { ReactNode } from "react"

/** Muestra una salida accesible cuando la página solicitada no está disponible. */
export function PageMessage({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight sm:text-5xl">
        {title}
      </h1>
      {children}
    </main>
  )
}
