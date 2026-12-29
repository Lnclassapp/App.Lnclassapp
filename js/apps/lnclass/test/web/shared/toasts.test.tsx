// @vitest-environment happy-dom
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Toasts } from "#web/components/toasts.tsx"
import type { Flash } from "#web/lib/flash.ts"
import { loadScreen } from "#web/lib/load-screen.ts"
import { dismissToast, flashToast, toast } from "#web/lib/toasts.ts"
import { useAction } from "#web/lib/use-action.ts"
import { texts } from "../communication/support.tsx"

let unmount: () => Promise<void>
beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()))
afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  for (let id = 1; id < 50; id += 1) dismissToast(`toast-${id}`)
})

const Send = () => {
  const { run } = useAction()
  return (
    <button type="button" id="envoyer" onClick={() => void run("/ecrit")}>
      Envoyer
    </button>
  )
}

/** Trois pages sous les notifications ; `/detour` est une page que le serveur redirige vers `/arrivee` avec un message. */
async function open(flash: readonly Flash[] = []) {
  const root = createRootRoute({
    component: () => (
      <>
        <Toasts flash={flash} />
        <Outlet />
      </>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/depart", component: Send }),
      createRoute({ getParentRoute: () => root, path: "/arrivee", component: () => <p>Arrivée</p> }),
      createRoute({ getParentRoute: () => root, path: "/detour", loader: () => loadScreen("/detour") }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/depart"] }),
  })
  await router.load()
  const host = document.body.appendChild(document.createElement("div"))
  const mounted = createRoot(host)
  unmount = async () => {
    await act(async () => mounted.unmount())
    host.remove()
  }
  await act(async () => mounted.render(<RouterProvider router={router as never} />))
  return {
    messages: () => texts(host, "#toasts p.text-mute"),
    hover: (href: string) => act(async () => void (await router.preloadRoute({ href } as never))),
    back: () => act(async () => router.history.back()),
    go: (href: string) => act(async () => router.navigate({ href })),
    refresh: () => act(async () => router.invalidate()),
    send: async () => {
      await act(async () => host.querySelector<HTMLElement>("#envoyer")?.click())
      await vi.waitFor(async () => {
        await act(async () => {})
        expect(router.state.location.pathname).toBe("/arrivee")
      })
    },
  }
}

it("chaque notification se pose sous les autres, après celle rendue avec la page", async () => {
  const { messages } = await open([{ kind: "notice", message: "Rendue avec la page" }])
  await act(async () => void toast("Première"))
  await act(async () =>
    flashToast({
      kind: "notice",
      message: "Principal",
      also: [
        { kind: "alert", message: "Annexe 1" },
        { kind: "alert", message: "Annexe 2" },
      ],
    }),
  )
  expect(messages()).toEqual(["Rendue avec la page", "Première", "Principal", "Annexe 1", "Annexe 2"])
})

it("une erreur reste tant que la page reste, relecture comprise, et part avec elle", async () => {
  const { messages, go, refresh } = await open([{ kind: "alert", message: "Rendue avec la page" }])
  await act(async () => void toast("Copie non envoyée", { type: "error" }))
  await refresh()
  await go("/depart?page=2")
  expect(messages()).toEqual(["Rendue avec la page", "Copie non envoyée"])
  await go("/arrivee")
  expect(messages()).toEqual([])
})

it("le message d'une écriture suit sa redirection, puis part avec la page d'arrivée", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ redirect: "/arrivee", flash: { kind: "alert", message: "Enregistré" } }))
  const { messages, go, send } = await open()
  await act(async () => void toast("Ancienne", { type: "error" }))
  await send()
  expect(messages()).toEqual(["Enregistré"])
  await go("/depart")
  expect(messages()).toEqual([])
})

it("le message d'une page redirigée se lit sur la page d'arrivée", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ redirect: "/arrivee", flash: { kind: "alert", message: "Page réservée" } }, { status: 403 }),
  )
  const { messages, go } = await open()
  await go("/detour")
  expect(messages()).toEqual(["Page réservée"])
})

it("survoler un lien qui sera redirigé ne dit rien ; le message vient après le clic, une seule fois", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ redirect: "/arrivee", flash: { kind: "alert", message: "Séance terminée" } }))
  const { messages, hover, go, back } = await open()
  await hover("/detour")
  expect(messages()).toEqual([])
  await go("/arrivee")
  expect(messages()).toEqual([])
  await go("/depart")
  await go("/detour")
  expect(messages()).toEqual(["Séance terminée"])
  await go("/depart")
  await back()
  expect(messages()).toEqual([])
})
