import { createMemoryHistory } from "@tanstack/react-router"
import { expect, it } from "vitest"
import { getRouter } from "#web/router.tsx"

it.each(["/teams/schools", "/teams/accounts", "/school-admin/classrooms", "/courses"])(
  "%s : une recherche dans l'adresse relit l'écran",
  (path) => {
    const router = getRouter()
    const screen = (search: object) => router.matchRoutes(path, search).at(-1)?.id
    expect(screen({ search: "lyc" })).not.toBe(screen({}))
    expect(screen({ search: "lyc" })).toBe(screen({ search: "lyc" }))
  },
)

it("le cadre commun de la page n'est pas relu pour une recherche", () => {
  const router = getRouter()
  expect(router.matchRoutes("/teams/schools", { search: "lyc" })[0]?.id).toBe(router.matchRoutes("/teams/schools", {})[0]?.id)
})

it.each([
  "/students/classroom/change/confirm?link_token=653366650e55",
  "/students/classroom/change/confirm?link_token=65336e665055",
  "/c/65b536665ec5?i=zzzzzz&i=k7m4q2zx",
  "/teams/schools?q=1.0&page=2",
  "/teams/schools?q=null",
])("%s : l'adresse reste telle qu'écrite", (href) => {
  const router = getRouter()
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [href] }) })
  expect(router.latestLocation.href).toBe(href)
})
