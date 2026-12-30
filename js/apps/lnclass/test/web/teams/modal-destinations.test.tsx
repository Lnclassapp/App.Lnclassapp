// @vitest-environment happy-dom
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ModalHost, ModalLink } from "#web/components/frame.tsx"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { EditClassroomSettings } from "#web/screens/school-admin/classroom-settings/edit.tsx"
import { NewCourse } from "#web/screens/teams/courses/new.tsx"
import { NewDeletionRequest } from "#web/screens/teams/deletion-requests/new.tsx"
import { NewSchoolClassroom } from "#web/screens/teams/school-classrooms/new.tsx"

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const shell = { shell: { ...EMPTY_SHELL, user }, theme: null, path: "/fenetre" }

let unmount: () => Promise<void>
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("scrollTo", vi.fn())
  // Remplacé par vite dans l'application.
  vi.stubGlobal("__ASSETS_VERSION__", "test")
})
afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
})

/** L'écran d'une fenêtre à `/fenetre`, ouverte seule ou depuis `/page` ; rend l'adresse où mène l'envoi du formulaire. */
async function destination(screen: ReactNode, form: string, body: unknown, start = "/fenetre"): Promise<string> {
  vi.stubGlobal("fetch", async () => Response.json(body))
  const root = createRootRoute({
    component: () => (
      <ModalHost>
        <Outlet />
      </ModalHost>
    ),
  })
  const route = (path: string, component: () => ReactNode) => createRoute({ getParentRoute: () => root, path, component })
  const opener = () => (
    <ModalLink href="/fenetre" id="lien">
      Ouvrir
    </ModalLink>
  )
  const router = createRouter({
    routeTree: root.addChildren([route("/page", opener), route("/fenetre", () => screen), route("$", () => <p>Arrivée</p>)]),
    history: createMemoryHistory({ initialEntries: [start] }),
  })
  await router.load()
  const host = document.body.appendChild(document.createElement("div"))
  const mounted = createRoot(host)
  unmount = async () => {
    await act(async () => mounted.unmount())
    host.remove()
  }
  await act(async () =>
    mounted.render(
      <ShellContext value={shell}>
        <RouterProvider router={router as never} />
      </ShellContext>,
    ),
  )
  await act(async () => host.querySelector<HTMLElement>("#lien")?.click())
  await act(async () => vi.waitFor(() => expect(host.querySelector(`#${form}`)).not.toBeNull()))
  await act(async () => host.querySelector(`#${form}`)?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
  expect(host.querySelector(`#${form}`)).toBeNull()
  return router.state.location.href
}

const course = <NewCourse options={{ levels: [], seriesGroups: [], materials: [] }} />
const classroom = (
  <NewSchoolClassroom schoolPublicId="lca" schoolName="Lycée" schoolYear="2026-2027" levels={[]} seriesGroups={[]} maxStudents={80} />
)
const flash = { kind: "notice", message: "Fait." }

it("une leçon créée dans une fenêtre ouverte seule : on arrive sur la leçon", async () => {
  expect(await destination(course, "course-form", { slug: "genetique", flash })).toBe("/courses/genetique")
})

it("une classe créée dans une fenêtre ouverte seule : on arrive sur la classe", async () => {
  expect(await destination(classroom, "classroom-form", { publicId: "abc", flash })).toBe("/classrooms/abc")
})

it("ouvertes par-dessus une page, les deux créations la laissent en place", async () => {
  expect(await destination(course, "course-form", { slug: "genetique", flash }, "/page")).toBe("/page")
  await unmount()
  expect(await destination(classroom, "classroom-form", { publicId: "abc", flash }, "/page")).toBe("/page")
})

it("les réglages d'une classe mènent la direction à la page du niveau", async () => {
  const settings = { name: "Tle D 2", prefix: "Tle D", suffix: "2", suffixMax: 9, freeName: false }
  const limits = { maxStudents: 80, maxStudentsLimit: 150, headcount: 0 }
  const screen = <EditClassroomSettings url="/reglages" archived={false} levelSlug="tle" settings={{ ...settings, ...limits }} />
  expect(await destination(screen, "classroom-settings-form", { flash })).toBe("/school-admin/levels/tle")
})

it("une demande de suppression ramène à la fiche du compte par son contact, ou à la recherche sans contact", async () => {
  const request = (contact: string | null) => (
    <NewDeletionRequest publicId="abc" displayName="Awa Koné" contact={contact} today="2026-10-02" />
  )
  const href = await destination(request("+2250700000001"), "deletion-request-form", { flash })
  expect(new URL(href, "http://test").pathname).toBe("/teams/accounts")
  expect(new URL(href, "http://test").searchParams.get("contact")).toBe("+2250700000001")
  await unmount()
  expect(await destination(request(null), "deletion-request-form", { flash })).toBe("/teams/accounts")
})
