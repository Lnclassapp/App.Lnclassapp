import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { vi } from "vitest"
import { EMPTY_SHELL, type ShellUser } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"

vi.stubGlobal("__ASSETS_VERSION__", "test")
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

const page = (screen: ReactNode, user: ShellUser | null = null) => (
  <ShellContext
    value={{ shell: { ...EMPTY_SHELL, user, publicPages: ["mission", "privacy", "terms", "sales_terms"] }, theme: null, path: "/" }}
  >
    {screen}
  </ShellContext>
)

/** Le rendu du serveur, sans JavaScript, relu comme un document. */
export const served = (screen: ReactNode, user: ShellUser | null = null): Document =>
  new DOMParser().parseFromString(renderToString(page(screen, user)), "text/html")
export const textOf = (root: ParentNode, selector: string): string | null =>
  root.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? null
export const textsOf = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll(selector)].map((element) => element.textContent?.replace(/\s+/g, " ").trim())

/** L'écran vivant dans happy-dom, l'horloge arrêtée ; `reply` prépare la prochaine réponse du serveur. */
export function liveScreen() {
  const fetched = vi.fn()
  let root: Root
  const one = <E extends HTMLElement = HTMLElement>(selector: string): E => {
    const element = document.querySelector<E>(selector)
    if (!element) throw new Error(`absent : ${selector}`)
    return element
  }
  const wait = (ms = 20) => act(() => vi.advanceTimersByTimeAsync(ms))
  return {
    fetched,
    one,
    wait,
    start() {
      vi.useFakeTimers()
      vi.stubGlobal("fetch", fetched)
      document.body.innerHTML = "<div></div>"
      root = createRoot(one("div"))
    },
    async stop() {
      await act(async () => root.unmount())
      vi.useRealTimers()
      fetched.mockReset()
    },
    show: (screen: ReactNode, user: ShellUser | null = null) => act(async () => root.render(page(screen, user))),
    reply: (body: unknown, status = 200) => fetched.mockImplementationOnce(async () => Response.json(body, { status })),
    async click(selector: string) {
      await act(async () => one(selector).click())
      await wait()
    },
    type: (selector: string, value: string) =>
      act(async () => {
        const field = one<HTMLInputElement>(selector)
        // React ne voit la frappe que par le vrai setter du navigateur.
        const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value)
        field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }))
        if (field instanceof HTMLSelectElement) field.dispatchEvent(new Event("input", { bubbles: true }))
      }),
    async enter(selector: string): Promise<boolean> {
      const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
      await act(async () => one(selector).dispatchEvent(event))
      await wait()
      return event.defaultPrevented
    },
    /** Les étapes visibles du formulaire. */
    openSteps: () =>
      [...document.querySelectorAll<HTMLElement>("fieldset[data-step]")].filter((step) => !step.hidden).map((step) => step.dataset.step),
    sent: () => JSON.parse(String(fetched.mock.calls.at(-1)?.[1]?.body)) as Record<string, unknown>,
  }
}
