// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import GlobalError from "./global-error"

afterEach(cleanup)

it("permite reintentar sin exponer el error de renderizado", () => {
  let attempts = 0
  render(
    <GlobalError
      error={"detalle interno"}
      retry={() => {
        attempts++
      }}
    />,
    { container: document },
  )
  expect(
    screen.queryByText(/detalle interno/),
    "ERROR: se mostró el detalle interno del fallo. POR QUÉ: puede incluir datos privados. CÓMO: usá un mensaje seguro en src/app/global-error.tsx.",
  ).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Volver a intentar" }))
  expect(
    attempts,
    "ERROR: no se reintentó la carga una sola vez. POR QUÉ: la pantalla debe permitir recuperarse. CÓMO: conectá retry al botón de src/app/global-error.tsx.",
  ).toBe(1)
})
