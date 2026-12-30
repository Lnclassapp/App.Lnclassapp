// @vitest-environment happy-dom
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ModalHost, ModalLink } from "#web/components/frame.tsx"
import { Modal } from "#web/components/modal.tsx"
import { useAction } from "#web/lib/use-action.ts"

let unmount: () => Promise<void>
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("scrollTo", vi.fn())
})
afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
})

const Send = () => {
  const { run } = useAction()
  return (
    <button type="button" id="envoyer" onClick={() => void run("/ecrit")}>
      Envoyer
    </button>
  )
}

/** Une fenêtre à l'adresse `/formulaire`, dont la page de retour est `/liste`. */
async function visit(start: string, form: ReactNode, reply: { status?: number; body: unknown } = { body: {} }) {
  const reads: string[] = []
  vi.stubGlobal("fetch", async () => Response.json(reply.body, { status: reply.status ?? 200 }))
  const root = createRootRoute({
    component: () => (
      <ModalHost>
        <Outlet />
      </ModalHost>
    ),
  })
  const route = (path: string, component: () => ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component, loader: () => void reads.push(path) })
  const router = createRouter({
    routeTree: root.addChildren([
      route("/liste", () => <p>Liste</p>),
      route("/ailleurs", () => <p>Ailleurs</p>),
      route("/page", () => (
        <ModalLink href="/formulaire" id="lien">
          Ouvrir
        </ModalLink>
      )),
      route("/formulaire", () => form),
    ]),
    history: createMemoryHistory({ initialEntries: [start] }),
  })
  await router.load()
  const host = document.body.appendChild(document.createElement("div"))
  const mounted = createRoot(host)
  unmount = async () => {
    await act(async () => mounted.unmount())
    host.remove()
  }
  await act(async () => mounted.render(<RouterProvider router={router as never} />))
  const press = async (id: string) => {
    await act(async () => vi.waitFor(() => expect(host.querySelector(`#${id}`)).not.toBeNull()))
    await act(async () => host.querySelector<HTMLElement>(`#${id}`)?.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
  }
  return { host, press, reads, path: () => router.state.location.pathname }
}

const form = (
  <Modal title="Formulaire" id="formulaire" open home="/liste">
    <Send />
  </Modal>
)

it("ouverte seule à son adresse, la fenêtre mène à sa page après l'envoi", async () => {
  const { path, press } = await visit("/formulaire", form)
  await press("envoyer")
  expect(path()).toBe("/liste")
})

it("la redirection du serveur passe avant la page de retour", async () => {
  const { path, press } = await visit("/formulaire", form, { body: { redirect: "/ailleurs" } })
  await press("envoyer")
  expect(path()).toBe("/ailleurs")
})

it("un envoi refusé reste sur la fenêtre", async () => {
  const { path, press, host } = await visit("/formulaire", form, { status: 422, body: { errors: { name: ["est vide"] } } })
  await press("envoyer")
  expect(path()).toBe("/formulaire")
  expect(host.querySelector("#formulaire")).not.toBeNull()
})

it("ouverte par-dessus une page, la fenêtre se ferme et la page reste", async () => {
  const { path, press, host } = await visit("/page", form)
  await press("lien")
  await press("envoyer")
  expect(path()).toBe("/page")
  expect(host.querySelector("#formulaire")).toBeNull()
})

it("l'envoi relit la page du dessous, pas la fenêtre fermée : son écran peut ne plus exister", async () => {
  const { press, reads } = await visit("/page", form)
  await press("lien")
  expect(reads).toEqual(["/page", "/formulaire"])
  await press("envoyer")
  expect(reads).toEqual(["/page", "/formulaire", "/page"])
})

it("une confirmation dans la fenêtre mène à la même page", async () => {
  const { path, press } = await visit(
    "/formulaire",
    <Modal title="Formulaire" id="formulaire" open home="/liste">
      <Modal title="Confirmer" id="confirmer" open>
        <Send />
      </Modal>
    </Modal>,
  )
  await press("envoyer")
  expect(path()).toBe("/liste")
})
