import type { AnyRouter } from "@tanstack/react-router"
import { describe, expect, it, vi } from "vitest"
import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import { isScreen } from "#web/lib/navigation-hooks.ts"
import { getRouter } from "#web/router.tsx"
import { PrintLink } from "#web/screens/catalog/revision-campaigns/print-link.tsx"
import { PrintSheet } from "#web/screens/catalog/revision-campaigns/print-sheet.tsx"
import { RevisionCampaign } from "#web/screens/catalog/revision-campaigns/show.tsx"
import { questions } from "../../server/api/catalog/practice-questions.ts"
import { page } from "../public-support.tsx"
import { lesson } from "./revision-support.ts"

// Servies par vite dans l'application.
vi.mock("@fonts/dm-sans-latin-wght-normal.woff2?url", () => ({ default: "" }))

const sheet = lesson([{ slug: "fractions", name: "Les fractions", practice: [questions.numeric] }])
const campaign: RevisionCampaignModel = {
  shortPath: "revision-fractions",
  notionName: "Les fractions",
  courseName: "Racines carrées",
  levelName: "3ème",
  sheet,
  revisionAttempt: "jeton",
}

describe("la fiche d'une campagne", () => {
  it("annonce la notion, son entraînement et le groupe, sans être indexée", async () => {
    const screen = await page(<RevisionCampaign {...campaign} />)
    expect(screen.meta("robots")).toBe("noindex")
    expect(screen.texts("main#revision_sheet h1")).toEqual(["Les fractions"])
    expect(screen.texts("main#revision_sheet > p")).toEqual(["3ème · Racines carrées"])
    expect(screen.links("main a[rel=nofollow]")).toEqual([["Rejoindre le groupe de révision", "/r/revision-fractions/groupe?from=sheet"]])
    expect(screen.count("[data-sheet-theme] form")).toBe(1)
    expect(screen.html).not.toContain("Voir plus")
  })

  it("d'une notion sans fiche garde son titre et son groupe", async () => {
    const screen = await page(<RevisionCampaign {...campaign} levelName={null} sheet={null} revisionAttempt={null} />)
    expect(screen.texts("main#revision_sheet > p")).toEqual(["Racines carrées"])
    expect(screen.count("[data-sheet-theme]")).toBe(0)
    expect(screen.count("a[rel=nofollow]")).toBe(1)
  })
})

it("la fiche imprimable porte la notion entière et l'adresse stable du groupe", async () => {
  const groupUrl = "https://lnclass.test/r/revision-fractions/groupe?from=print"
  const printable = lesson([{ slug: "fractions", name: "Les fractions" }])
  const screen = await page(<PrintSheet notionName="Les fractions" sheet={printable} groupUrl={groupUrl} />)
  expect(screen.meta("robots")).toBe("noindex")
  expect(screen.texts("main > h1")).toEqual(["Les fractions"])
  expect(screen.texts("main > p")[0]).toContain("choisis Imprimer")
  expect(screen.links("main > a")).toEqual([[groupUrl, groupUrl]])
  expect(screen.count("main form")).toBe(0)
})

it("le numéro donné, le lien ouvre la fiche à imprimer", async () => {
  const screen = await page(<PrintLink campaignPath="r1" />)
  expect(screen.links("turbo-frame#revision_contact_r1 a")).toEqual([["Ouvrir la fiche à imprimer", "/r/r1/imprimer"]])
})

describe("l'adresse courte à la racine", () => {
  const router = getRouter() as unknown as AnyRouter
  const routeOf = (path: string) => (isScreen(router, path) ? router.getMatchedRoutes(path)[2]?.id : null)

  it.each(["/r1", "/R1", "/revision-fractions", "/shell"])("%s est une fiche", (path) => {
    expect(routeOf(path)).toBe("/$short_path/")
  })

  it.each(["/manifest.json", "/blog", "/api", "/LOGIN", "/r", `/${"a".repeat(41)}`, "/deux/segments", "/fiche_1"])(
    "%s n'en est pas une",
    (path) => {
      expect(routeOf(path)).not.toBe("/$short_path/")
    },
  )

  it("une adresse de l'application gagne toujours", () => {
    expect(routeOf("/login")).toBe("/login/")
    expect(routeOf("/niveaux")).toBe("/niveaux/")
    expect(routeOf("/r/r1/imprimer")).toBe("/r/$short_path/imprimer/")
  })
})
