import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, vi } from "vitest"
import type { AnnouncementCard } from "#contracts/communication/inboxes.ts"
import { EMPTY_SHELL, type Role } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { dismissToast } from "#web/lib/toasts.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

export const card = (attributes: Partial<AnnouncementCard> = {}): AnnouncementCard => ({
  publicId: "abc123",
  title: "Rentrée",
  body: "Texte court.",
  illustration: "info",
  theme: "ciel",
  authorRole: "team",
  gender: "female",
  lastName: "Kamaté",
  materials: null,
  official: false,
  image: false,
  audio: false,
  dismissed: false,
  ...attributes,
})

type Page = { role?: Role | null; path?: string }
async function screen(node: ReactNode, { role = "student", path = "/announcements" }: Page) {
  const user = role && { name: "Awa", role, detail: null, avatarUrl: null, publicId: null, about: null }
  const page = <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path }}>{node}</ShellContext>
  const router = createRouter({
    routeTree: createRootRoute({ component: () => page }),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  return <RouterProvider router={router} />
}

/** Le HTML du serveur, lu comme un document. */
export async function render(node: ReactNode, page: Page = {}): Promise<HTMLElement> {
  const root = document.createElement("div")
  root.innerHTML = renderToString(await screen(node, page))
  return root
}

const unmounts: (() => void)[] = []
/** L'écran vivant, dans la page. */
export async function mount(node: ReactNode, page: Page = {}): Promise<HTMLElement> {
  const container = document.body.appendChild(document.createElement("div"))
  const root = createRoot(container)
  const element = await screen(node, page)
  await act(async () => root.render(element))
  unmounts.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  return container
}
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount()
  for (let id = 1; id < 50; id += 1) dismissToast(`toast-${id}`)
})

export function one<E extends Element = HTMLElement>(root: ParentNode, selector: string): E {
  const found = root.querySelectorAll<E>(selector)
  const [first] = found
  if (!first || found.length > 1) throw new Error(`${found.length} élément(s) pour ${selector}`)
  return first
}
export const texts = (root: ParentNode, selector: string): string[] =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent ?? "")
export const press = (button: HTMLElement): Promise<void> => act(async () => button.click())

/** L'API, réduite à ses réponses ; rend les appels faits : « POST /api/… ». */
export function stubApi(replies: Record<string, { status?: number; body: unknown }>): string[] {
  const calls: string[] = []
  vi.stubGlobal("fetch", async (url: string, { method = "GET" }: RequestInit = {}) => {
    calls.push(`${method} ${url}`)
    const reply = replies[`${method} ${url}`]
    if (!reply) throw new Error(`appel imprévu : ${method} ${url}`)
    return Response.json(reply.body, { status: reply.status ?? 200 })
  })
  return calls
}
