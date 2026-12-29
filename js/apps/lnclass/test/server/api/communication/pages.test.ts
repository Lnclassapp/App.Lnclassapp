import { inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it } from "vitest"
import { ONLINE_PAGES, PUBLIC_PAGE_PATHS, type PublicPageName } from "#contracts/communication/pages.ts"
import pages, { publicPages } from "#server/api/communication/pages.routes.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(pages)
afterEach(() => void testApp(pages))
const PATHS = Object.entries(PUBLIC_PAGE_PATHS) as [PublicPageName, string][]
const statuses = () => Promise.all(PATHS.map(async ([, path]) => (await visitor().get(`/api${path}`)).status))

it("les quatre pages sont en ligne, à leur adresse française", async () => {
  expect(ONLINE_PAGES).toEqual(["mission", "privacy", "terms", "sales_terms"])
  expect(PUBLIC_PAGE_PATHS).toEqual({
    mission: "/mission",
    privacy: "/confidentialite",
    terms: "/conditions-utilisation",
    sales_terms: "/conditions-vente",
  })
  for (const [page, path] of PATHS) expect(await visitor().get(`/api${path}`)).toMatchObject({ status: 200, json: { page } })
})

it("hors ligne, une page répond 404, au visiteur comme à l'élève connecté", () =>
  inRollback(async () => {
    testApp(publicPages([]))
    expect(await statuses()).toEqual([404, 404, 404, 404])
    expect((await (await signInAs("student")).get("/api/mission")).status).toBe(404)
  })())

it("une page mise en ligne laisse les autres à 404", async () => {
  testApp(publicPages(["mission"]))
  expect(await statuses()).toEqual([200, 404, 404, 404])
})
