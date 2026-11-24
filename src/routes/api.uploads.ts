import { createFileRoute } from "@tanstack/react-router"
import { MAX_UPLOAD_BYTES, uploadFileSchema } from "../lib/upload-policy"
import { getStorage } from "../server/storage"

const MAX_MULTIPART_OVERHEAD_BYTES = 65_536
const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + MAX_MULTIPART_OVERHEAD_BYTES

export const Route = createFileRoute("/api/uploads")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!__LOCAL_DEV_SERVER__) return new Response(null, { status: 404 })
        const length = Number(request.headers.get("content-length"))
        if (!Number.isSafeInteger(length) || length <= 0)
          return new Response(null, { status: 411 })
        if (length > MAX_MULTIPART_BYTES)
          return new Response(null, { status: 413 })

        const form = await request.formData().catch(() => null)
        const file = uploadFileSchema.safeParse(form?.get("file"))
        if (!file.success) return new Response(null, { status: 400 })

        const id = crypto.randomUUID()
        await getStorage().upload(id, file.data, {
          contentType: file.data.type,
        })
        return Response.json({ id, type: file.data.type }, { status: 201 })
      },
    },
  },
})
