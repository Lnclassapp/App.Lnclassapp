// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Title } from "#web/layouts/title.tsx"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"

const titles = () => [...document.querySelectorAll("title")].map((title) => title.textContent)
const inShell = (screen: ReactNode) => <ShellContext value={{ shell: EMPTY_SHELL, theme: null, path: "/" }}>{screen}</ShellContext>

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true))
afterEach(() => vi.unstubAllGlobals())

it("une page d'erreur redessinée dans le navigateur ne garde qu'un titre, puis laisse la place au suivant", async () => {
  document.head.innerHTML = "<title>Accès interdit · Lnclass</title>"
  const root = createRoot(document.createElement("div"))
  await act(async () => root.render(inShell(<Title key="403">Accès interdit</Title>)))
  expect(titles()).toEqual(["Accès interdit · Lnclass"])
  await act(async () => root.render(inShell(<Title key="menu">Menu</Title>)))
  expect(titles()).toEqual(["Menu · Lnclass"])
  await act(async () => root.unmount())
  expect(titles()).toEqual([])
})
