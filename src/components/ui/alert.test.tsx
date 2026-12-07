// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Alert, AlertTitle } from "./alert"

afterEach(cleanup)

it("shows the alert and applies the caller's padding override", () => {
  render(
    <Alert className="px-8">
      <AlertTitle>Archivo inválido</AlertTitle>
    </Alert>,
  )
  const alert = screen.getByRole("alert")
  expect(alert.textContent).toContain("Archivo inválido")
  expect(alert.classList.contains("px-8")).toBe(true)
  expect(alert.classList.contains("px-3")).toBe(false)
})
