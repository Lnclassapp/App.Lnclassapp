import { expect, it, vi } from "vitest"
import { visit } from "#web/lib/navigation-hooks.ts"

const locationOf = (href: string) => {
  const { pathname, search, hash } = new URL(href, "http://local")
  return { pathname, searchStr: search, hash: hash.slice(1) }
}

/** Vitest charge le routeur dans sa version serveur, qui ne navigue pas : seul ce que `visit` lui demande est regardé. */
function opened(href: string) {
  const state = { location: locationOf(href) }
  const invalidate = vi.fn(async () => {})
  const navigate = vi.fn(async (to: { href: string }) => {
    state.location = locationOf(to.href)
  })
  return { router: { state, navigate, invalidate, getMatchedRoutes: () => [[], {}, {}] } as never, navigate, invalidate }
}

const visited = async (from: string, to: string, options = {}) => {
  const { router, navigate, invalidate } = opened(from)
  await visit(router, to, options)
  expect(navigate).toHaveBeenCalledTimes(1)
  return invalidate.mock.calls.length
}

it("après une écriture, une redirection vers une ancre de la page ouverte la relit", async () => {
  expect(await visited("/teams/referential", "/teams/referential#vacances", { written: true })).toBe(1)
})

it.each([
  ["un simple lien vers une ancre", "/teams/referential", {}],
  ["une écriture qui mène à une autre page", "/teams", { written: true }],
  ["une écriture qui change la recherche", "/teams/referential?page=2", { written: true }],
  ["une écriture qui rend la même adresse", "/teams/referential#vacances", { written: true }],
])("%s : le routeur relit seul ce qu'il faut, rien de plus", async (_title, from, options) => {
  expect(await visited(from, "/teams/referential#vacances", options)).toBe(0)
})
