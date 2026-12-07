// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { UploadDemo } from "./upload-demo"

afterEach(cleanup)

it("does not offer an upload outside the local development server", () => {
  render(<UploadDemo />)

  expect(screen.queryByRole("button", { name: "Subir archivo" })).toBeNull()
  expect(
    screen.getByText(
      "El ejemplo de subida está disponible en desarrollo local.",
    ),
  ).toBeTruthy()
})
