import { readFileSync } from "node:fs"
import { isRedirect } from "@tanstack/react-router"
import { expect, it } from "vitest"
import { railsAction } from "#server/http/rails-routes.ts"
import { Route as Join } from "#web/routes/join/index.tsx"
import { visitor, withDatabase } from "../support/index.ts"

withDatabase()
const pages = readFileSync(new URL("../../src/web/routeTree.gen.ts", import.meta.url), "utf8")

it("les adresses d'images de notions et de questions ne mènent plus nulle part", async () => {
  for (const [method, path] of [
    ["get", "/images/fiches/abc"],
    ["post", "/teams/essential-images"],
    ["post", "/teams/question-images"],
  ] as const) {
    expect(railsAction(method.toUpperCase(), path), path).toBeNull()
    for (const asked of [path, `/api${path}`]) expect((await visitor()[method](asked)).status, asked).toBe(404)
  }
})

it("courses/:course_slug/fiche est servie par la leçon, en lecture seule", async () => {
  expect(railsAction("GET", "/courses/thales/fiche")).toBe("catalog/courses#fiche")
  expect(pages).toContain("'/courses/$course_slug/fiche/'")
  for (const method of ["post", "patch", "put", "delete"] as const) {
    expect(railsAction(method.toUpperCase(), "/courses/thales/fiche"), method).toBeNull()
    for (const path of ["/courses/thales/fiche", "/api/courses/thales/fiche"])
      expect((await visitor()[method](path)).status, `${method} ${path}`).toBe(404)
  }
})

it("/join, encore imprimée, mène à l'inscription de l'élève : redirection permanente", () => {
  const beforeLoad = Join.options.beforeLoad as unknown as () => void
  let thrown: unknown
  try {
    beforeLoad()
  } catch (error) {
    thrown = error
  }
  expect(isRedirect(thrown) && [thrown.options.href, thrown.status]).toEqual(["/student-signup", 301])
})
