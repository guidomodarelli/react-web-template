import { z } from "zod"

export const MAX_UPLOAD_BYTES = 5_242_880

const fileTypes = z.enum([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
])

export const uploadFileSchema = z
  .file()
  .min(1)
  .max(MAX_UPLOAD_BYTES)
  .refine((file) => fileTypes.safeParse(file.type).success)

export const fileKeySchema = z.uuid()
