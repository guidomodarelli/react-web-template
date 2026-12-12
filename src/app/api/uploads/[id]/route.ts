import { fileKeySchema } from "@/lib/upload-policy"
import { getStorage } from "@/server/storage"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 })
  const id = fileKeySchema.safeParse((await params).id)
  if (!id.success) return new Response(null, { status: 404 })
  const storage = getStorage()
  if (!(await storage.exists(id.data)))
    return new Response(null, { status: 404 })
  // El proxy local de R2 consume el cuerpo al acceder a `body`. El modo stream
  // reutiliza ese flujo y evita una segunda lectura mediante `arrayBuffer()`.
  const object = await storage.download(id.data, { as: "stream" })

  const image = object.contentType.startsWith("image/")
  const download = new URL(request.url).searchParams.has("download")
  return new Response(object.stream(), {
    headers: {
      "Content-Type": object.contentType,
      "Content-Disposition": image && !download ? "inline" : "attachment",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  })
}
