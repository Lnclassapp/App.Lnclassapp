// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { Lazy } from "#web/components/lazy.tsx"

vi.stubGlobal("__ASSETS_VERSION__", "test")
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
vi.stubGlobal(
  "IntersectionObserver",
  class {
    readonly seen: (entries: { isIntersecting: boolean }[]) => void
    constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
      this.seen = seen
    }
    observe() {
      this.seen([{ isIntersecting: true }])
    }
    disconnect() {}
  },
)

/** Le contenu du morceau quand sa lecture échoue. */
const failed = async (error?: () => ReactNode): Promise<string> => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "internal" }, { status: 500 }))
  const main = document.createElement("main")
  const root = createRoot(main)
  await act(async () =>
    root.render(
      <Lazy path="/morceau" id="morceau" loading="En attente" {...(error && { error })}>
        {() => "Lu"}
      </Lazy>,
    ),
  )
  await act(async () => new Promise((done) => setTimeout(done, 20)))
  const html = main.querySelector("#morceau")?.innerHTML ?? "absent"
  await act(async () => root.unmount())
  return html
}

it("un morceau qui échoue montre l'erreur, sauf si l'écran a choisi de ne rien montrer", async () => {
  expect(await failed()).toContain("<button")
  expect(await failed(() => "Plus tard")).toBe("Plus tard")
  expect(await failed(() => null)).toBe("")
})
