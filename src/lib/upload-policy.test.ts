// @vitest-environment node
import { expect, it } from "vitest"
import { MAX_UPLOAD_BYTES, uploadFileSchema } from "./upload-policy"

it("accepts supported files and rejects empty, oversized or unsupported uploads", () => {
  expect(
    uploadFileSchema.safeParse(
      new File(["content"], "note.txt", { type: "text/plain" }),
    ).success,
  ).toBe(true)
  expect(
    uploadFileSchema.safeParse(new File([], "note.txt", { type: "text/plain" }))
      .success,
  ).toBe(false)
  expect(
    uploadFileSchema.safeParse(
      new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "big.txt", {
        type: "text/plain",
      }),
    ).success,
  ).toBe(false)
  expect(
    uploadFileSchema.safeParse(
      new File(["<svg/>"], "image.svg", { type: "image/svg+xml" }),
    ).success,
  ).toBe(false)
})
