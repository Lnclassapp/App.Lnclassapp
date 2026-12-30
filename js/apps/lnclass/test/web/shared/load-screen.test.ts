import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router"
import { expect, it } from "vitest"
import { pathOf } from "#web/lib/load-screen.ts"
import { wholeAddress } from "#web/lib/server-request.ts"

/** L'adresse demandée au serveur, une fois passée par le routeur puis par `fetch`. */
function asked(address: string): string {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [address] }),
  })
  const { pathname, search } = new URL(pathOf(router.latestLocation), "https://lnclass.test")
  return pathname + search
}

it.each([
  "/courses/maths%20",
  "/courses/maths%0A",
  "/courses/le%20cours",
  "/courses/%C3%A9t%C3%A9",
  "/courses/a%2Fb",
  "/courses/a%25b",
  "/courses?q=le+cours",
])("%s est demandée telle quelle", (address) => expect(asked(address)).toBe(address))

it.each([
  ["/courses/maths%20", "/courses/maths%2520"],
  ["/courses/maths%20%0A", "/courses/maths%2520%250A"],
  ["/courses/maths%20?q=a", "/courses/maths%20?q=a"],
  ["/courses/le%20cours", "/courses/le%20cours"],
  ["/exercises/100%", "/exercises/100%25"],
  ["/exercises/a%zz?q=a", "/exercises/a%25zz?q=a"],
  ["/exercises/100%25", "/exercises/100%25"],
  ["/courses/a%C3%A9%2", "/courses/a%C3%A9%252"],
])("au serveur, %s garde ses espaces de la fin et ses « %% » seuls", (address, kept) => {
  const request = new Request(`https://lnclass.test${address}`, { headers: { "accept-language": "fr" } })
  const whole = wholeAddress(request)
  expect(whole.url).toBe(`https://lnclass.test${kept}`)
  expect(whole.headers.get("accept-language")).toBe("fr")
})
