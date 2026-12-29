// @vitest-environment happy-dom
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ModalHost, ModalLink } from "#web/components/frame.tsx"
import { Modal } from "#web/components/modal.tsx"
import { Toasts } from "#web/components/toasts.tsx"
import { loadScreen } from "#web/lib/load-screen.ts"

const scroll = vi.fn()
let unmount: () => Promise<void>

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("scrollTo", scroll)
  scroll.mockClear()
})
afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
})

/** Une page, son lien qui ouvre `/formulaire` en fenêtre, et la fenêtre suivante du même cadre, `/resultat`. */
async function openForm(): Promise<HTMLElement> {
  const root = createRootRoute({
    component: () => (
      <ModalHost>
        <Toasts flash={[]} />
        <Outlet />
      </ModalHost>
    ),
  })
  const route = (path: string, component: () => ReactNode) => createRoute({ getParentRoute: () => root, path, component })
  const lost = createRoute({ getParentRoute: () => root, path: "/perdu", loader: () => loadScreen("/perdu") })
  const router = createRouter({
    routeTree: root.addChildren([
      lost,
      route("/page", () => (
        <ModalLink href="/formulaire" id="lien">
          Inviter
        </ModalLink>
      )),
      route("/formulaire", () => (
        <Modal title="Formulaire" id="formulaire" open>
          <ModalLink href="/resultat" id="suite">
            Suite
          </ModalLink>
          <ModalLink href="/perdu" id="perdu">
            Ancien
          </ModalLink>
        </Modal>
      )),
      route("/resultat", () => <Modal title="Résultat" id="resultat" open />),
    ]),
    history: createMemoryHistory({ initialEntries: ["/page"] }),
    scrollRestoration: true,
  })
  await router.load()
  const host = document.body.appendChild(document.createElement("div"))
  const mounted = createRoot(host)
  unmount = async () => {
    await act(async () => mounted.unmount())
    host.remove()
  }
  await act(async () => mounted.render(<RouterProvider router={router as never} />))
  scroll.mockClear()
  await follow(host, "lien", "formulaire")
  return host
}

async function follow(host: HTMLElement, link: string, dialog: string): Promise<void> {
  const element = host.querySelector<HTMLElement>(`#${link}`)
  element?.focus()
  await act(async () => element?.click())
  await act(async () => vi.waitFor(() => expect(host.querySelector(`#${dialog}`)).not.toBeNull()))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
}

it("une fenêtre ouverte par-dessus une page ne la fait pas défiler", async () => {
  await openForm()
  expect(scroll).not.toHaveBeenCalled()
})

it("la seconde fenêtre d'un cadre rend le focus à ce qui a ouvert la première", async () => {
  const host = await openForm()
  await follow(host, "suite", "resultat")
  // Un navigateur retire le focus d'une fenêtre qu'il ferme ; happy-dom le laisse.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  await act(async () => host.querySelector<HTMLDialogElement>("#resultat")?.close())
  expect(host.querySelector("dialog")).toBeNull()
  expect(document.activeElement?.id).toBe("lien")
})

it("redirigée hors du cadre avec un message, la fenêtre se ferme et le message se lit une fois sur la page", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ redirect: "/page", flash: { kind: "alert", message: "Déjà traité" } }))
  const host = await openForm()
  await act(async () => host.querySelector<HTMLElement>("#perdu")?.click())
  await act(async () => vi.waitFor(() => expect(host.querySelector("dialog")).toBeNull()))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
  expect([...host.querySelectorAll("#toasts [role=alert]")].map((shown) => shown.textContent?.includes("Déjà traité"))).toEqual([true])
})
