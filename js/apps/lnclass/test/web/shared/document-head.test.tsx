import { createMemoryHistory, RouterProvider } from "@tanstack/react-router"
import { renderToString } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { bindServerRequest } from "#web/lib/server-request.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { getRouter } from "#web/router.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")
afterEach(() => bindServerRequest(() => undefined))

it("le document donne à Trix le nonce de sa feuille, sous le nom que lit Trix", async () => {
  bindServerRequest(() => ({
    apiFetch: async () => Response.json(EMPTY_SHELL),
    nonce: "abc123==",
    url: "/absente",
    theme: null,
    flash: [],
    status: 200,
    setCookies: [],
    renderMath: (html) => html,
  }))
  const router = getRouter()
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: ["/absente"] }) })
  await router.load()
  expect(renderToString(<RouterProvider router={router} />)).toContain('<meta name="csp-nonce" content="abc123=="/>')
})
