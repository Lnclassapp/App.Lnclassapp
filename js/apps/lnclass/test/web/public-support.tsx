import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { Window } from "happy-dom"
import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { vi } from "vitest"
import { EMPTY_SHELL, type Role, type ShellModel, type ShellUser } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

export const user = (role: Role): ShellUser => ({ name: "Awa Koné", role, detail: null, avatarUrl: null, publicId: null, about: null })
const PAGES: ShellModel["publicPages"] = ["mission", "privacy", "terms", "sales_terms"]

/** L'écran rendu comme par le serveur, puis relu : `all` donne les textes, `one` un seul élément. */
export async function page(screen: ReactNode, shell: Partial<ShellModel> = {}) {
  const context = { shell: { ...EMPTY_SHELL, publicPages: PAGES, ...shell }, theme: null, path: "/" }
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <ShellContext value={context}>{screen}</ShellContext> }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await router.load()
  const html = renderToString(<RouterProvider router={router as never} />)
  const { document } = new Window()
  document.write(`<!DOCTYPE html><html><body>${html}</body></html>`)
  const all = (selector: string) => [...document.querySelectorAll(selector)]
  const text = (element: { textContent: string | null }) => (element.textContent ?? "").replace(/\s+/g, " ").trim()
  return {
    html,
    count: (selector: string) => all(selector).length,
    texts: (selector: string) => all(selector).map(text),
    attributes: (selector: string, name: string) => all(selector).map((element) => element.getAttribute(name)),
    /** Les liens : [texte, adresse]. */
    links: (selector: string) => all(selector).map((element) => [text(element), element.getAttribute("href")]),
    meta: (name: string) => document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute("content") ?? null,
    head: () =>
      all("meta[name], meta[property], link[rel=canonical]").map((element) =>
        ["name", "property", "rel"].map((key) => element.getAttribute(key)).find(Boolean),
      ),
  }
}
