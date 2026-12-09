import { useState, useSyncExternalStore, type SubmitEvent } from "react"
import { z } from "zod"
import { fileKeySchema } from "../lib/upload-policy"
import { Alert, AlertTitle } from "./ui/alert"

const uploadResult = z.object({ id: fileKeySchema, type: z.string() })

const subscribeToNothing = () => () => {}

/** Es `false` en el servidor y durante la hidratación, y `true` apenas React tomó el control de la página. */
const useHydrated = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  )

export function UploadDemo() {
  const hydrated = useHydrated()
  const [result, setResult] = useState<z.infer<typeof uploadResult>>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  async function upload(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(false)
    setResult(undefined)
    try {
      const response = await fetch("/api/uploads", {
        method: "POST",
        body: new FormData(event.currentTarget),
      })
      if (!response.ok)
        throw new Error(`Upload failed with HTTP ${response.status}`)
      setResult(uploadResult.parse(await response.json()))
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <p className="mb-4 text-sm font-semibold text-teal-800">
        TanStack Start · Cloudflare Workers
      </p>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight sm:text-6xl">
        Archivos en R2
      </h1>
      {__LOCAL_DEV_SERVER__ ? (
        <form
          onSubmit={upload}
          className="grid gap-4 border-t border-slate-300 pt-6"
        >
          <label htmlFor="file" className="font-medium">
            Elegí un archivo
          </label>
          <p id="file-help" className="text-sm text-slate-700">
            PNG, JPEG, WebP, PDF o texto. Hasta 5 MB.
          </p>
          <input
            required
            id="file"
            name="file"
            type="file"
            className="min-w-0"
            aria-describedby="file-help"
            accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
          />
          <button
            disabled={pending || !hydrated}
            className="w-fit rounded-lg bg-teal-800 px-5 py-2 text-white disabled:opacity-60"
            type="submit"
          >
            {pending ? "Subiendo…" : "Subir archivo"}
          </button>
        </form>
      ) : (
        <p>El ejemplo de subida está disponible en desarrollo local.</p>
      )}
      {error && (
        <Alert variant="destructive" className="mt-5">
          <AlertTitle>
            No se pudo subir el archivo. Revisá el formato y tamaño e intentá de
            nuevo.
          </AlertTitle>
        </Alert>
      )}
      {result && <UploadResult result={result} />}
    </main>
  )
}

function UploadResult({ result }: { result: z.infer<typeof uploadResult> }) {
  return (
    <div className="mt-6 grid gap-4" aria-live="polite">
      {result.type.startsWith("image/") && (
        <img
          className="max-h-80 rounded-lg object-contain object-left"
          src={`/api/uploads/${result.id}`}
          alt="Vista previa del archivo subido"
        />
      )}
      <a
        className="w-fit text-teal-800 underline"
        href={`/api/uploads/${result.id}?download`}
      >
        Descargar archivo
      </a>
    </div>
  )
}
