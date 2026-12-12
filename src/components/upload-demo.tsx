import { UploadForm } from "./upload-form"

export function UploadDemo() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <p className="mb-4 text-sm font-semibold text-teal-800">
        Next.js · Cloudflare Workers
      </p>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight sm:text-6xl">
        Archivos en R2
      </h1>
      {process.env.NODE_ENV === "development" ? (
        <UploadForm />
      ) : (
        <p>El ejemplo de subida está disponible en desarrollo local.</p>
      )}
    </main>
  )
}
