// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import NotFound from "./not-found"

afterEach(cleanup)

it("permite volver al inicio desde una URL inexistente", () => {
  render(<NotFound />)
  expect(
    screen.getByRole("link", { name: "Volver al inicio" }).getAttribute("href"),
    "ERROR: el enlace de la página inexistente no lleva al inicio. POR QUÉ: el usuario queda sin salida. CÓMO: enlazá a / en src/app/not-found.tsx.",
  ).toBe("/")
})
