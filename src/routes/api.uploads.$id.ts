import { createFileRoute } from "@tanstack/react-router"
import { fileKeySchema } from "../lib/upload-policy"
import { getStorage } from "../server/storage"

export const Route = createFileRoute("/api/uploads/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!__LOCAL_DEV_SERVER__) return new Response(null, { status: 404 })
        const id = fileKeySchema.safeParse(params.id)
        if (!id.success) return new Response(null, { status: 404 })
        const storage = getStorage()
        if (!(await storage.exists(id.data)))
          return new Response(null, { status: 404 })
        const object = await storage.download(id.data)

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
      },
    },
  },
})
