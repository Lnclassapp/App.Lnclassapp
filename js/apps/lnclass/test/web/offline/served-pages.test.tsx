// @vitest-environment happy-dom
import { createRootRoute, createRoute, Outlet, RouterProvider } from "@tanstack/react-router"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { A } from "#web/components/a.tsx"
import { OfflineBanner } from "#web/components/offline-banner.tsx"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SAVED_AT_HEADER } from "#web/lib/served.ts"
import { getRouter } from "#web/router.tsx"
import { one, press } from "../communication/support.tsx"

vi.mock("@fonts/dm-sans-latin-wght-normal.woff2?url", () => ({ default: "" }))
vi.stubGlobal("scrollTo", () => {})

const STUDENT = "student"
const saved = new Date(2026, 10, 5, 9, 7).toISOString()
/** Les adresses lues, et celles que le téléphone sert lui-même. */
let asked: string[]
let kept: Set<string>
let leave = () => {}

/** Le vrai routeur de l'application, sur deux écrans : l'accueil, qui a un lien, et un cours. */
async function openApp(): Promise<HTMLElement> {
  const root = createRootRoute({
    component: () => (
      <>
        <OfflineBanner role={STUDENT} />
        <Outlet />
      </>
    ),
  })
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component, loader: ({ location }) => loadScreen(pathOf(location)) })
  const routeTree = root.addChildren([page("/home", () => <A href="/course">Cours</A>), page("/course", () => <A href="/home">Accueil</A>)])
  window.history.replaceState(null, "", "/home")
  const router = getRouter()
  router.update({ ...router.options, routeTree } as never)
  const container = document.body.appendChild(document.createElement("div"))
  const app = createRoot(container)
  await act(async () => app.render(<RouterProvider router={router as never} />))
  leave = () => {
    act(() => app.unmount())
    container.remove()
  }
  return container
}
const hover = (link: Element) =>
  act(async () => {
    link.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))
    await new Promise((done) => setTimeout(done, 150))
  })

beforeEach(() => {
  asked = []
  kept = new Set()
  vi.stubGlobal("fetch", async (url: string) => {
    const path = new URL(url, "http://localhost").pathname.replace("/api", "")
    asked.push(path)
    return Response.json({}, { headers: kept.has(path) ? { [SAVED_AT_HEADER]: saved } : {} })
  })
})
afterEach(() => leave())

it("lire une page au survol ne change pas le bandeau ; l'ouvrir ensuite, sans la relire, le met à jour", async () => {
  kept.add("/course")
  const page = await openApp()
  const banner = one(page, "#offline_status")
  expect([asked, banner.hidden]).toEqual([["/home"], true])

  await hover(one(page, "a"))
  expect([asked, banner.hidden]).toEqual([["/home", "/course"], true])

  await press(one(page, "a"))
  expect(one(page, "a").textContent).toBe("Accueil")
  expect(asked).toEqual(["/home", "/course"])
  expect([banner.hidden, banner.textContent]).toEqual([false, expect.stringContaining("Gardée le 05/11 à 09:07")])
})

it("sur une page gardée, le survol d'une page du serveur laisse le bandeau ; l'ouvrir le retire", async () => {
  kept.add("/home")
  const page = await openApp()
  const banner = one(page, "#offline_status")
  expect(banner.hidden).toBe(false)
  await hover(one(page, "a"))
  expect([asked, banner.hidden]).toEqual([["/home", "/course"], false])
  await press(one(page, "a"))
  expect([one(page, "a").textContent, banner.hidden]).toEqual(["Accueil", true])
})
