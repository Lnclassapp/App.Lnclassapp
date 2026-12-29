// @vitest-environment happy-dom
import { createMemoryHistory } from "@tanstack/react-router"
import { expect, it } from "vitest"
import { wholeAddress } from "#web/lib/server-request.ts"
import { getRouter } from "#web/router.tsx"

const SITE = "https://lnclass.test"

// Lue autrement qu'au serveur, l'adresse fait refaire toute la page (erreur 418).
it.each([
  "/exercises/100%",
  "/exercises/a%zz?q=a",
  "/courses/thales%20",
  "/courses/thales%20?q=1",
  "/courses/caf%C3%A9",
  "/courses/thales?q=1",
])("%s : le navigateur lit la même adresse que le serveur, et la garde affichée", (address) => {
  const served = new URL(wholeAddress(new Request(SITE + address)).url)
  const server = getRouter()
  server.update({ ...server.options, history: createMemoryHistory({ initialEntries: [served.pathname + served.search] }) })

  ;(window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(SITE + address)
  const browser = getRouter()
  expect(browser.latestLocation.pathname).toBe(server.latestLocation.pathname)
  expect(browser.latestLocation.searchStr).toBe(server.latestLocation.searchStr)
  expect(() => browser.matchRoutes(browser.latestLocation)).not.toThrow()
  expect(window.location.href).toBe(SITE + address)
})
