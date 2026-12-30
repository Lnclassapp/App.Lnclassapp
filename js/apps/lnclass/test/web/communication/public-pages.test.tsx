import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"
import mission from "#i18n/generated/communication/pages/mission.ts"
import privacy from "#i18n/generated/communication/pages/privacy.ts"
import salesTerms from "#i18n/generated/communication/pages/sales_terms.ts"
import terms from "#i18n/generated/communication/pages/terms.ts"
import { publicPageLinks } from "#web/lib/public-pages.ts"
import { Help } from "#web/screens/communication/help/show.tsx"
import { Mission } from "#web/screens/communication/pages/mission.tsx"
import { type PageText, TextPage } from "#web/screens/communication/pages/page.tsx"
import { Privacy } from "#web/screens/communication/pages/privacy.tsx"
import { SalesTerms } from "#web/screens/communication/pages/sales-terms.tsx"
import { Terms } from "#web/screens/communication/pages/terms.tsx"
import { page, user } from "../public-support.tsx"

const SHORT: PageText = {
  page_title: "Page courte",
  title: "Une page courte",
  sections: {
    "premiere-section": { title: "Première section", paragraphs: ["Un premier paragraphe.", "Un second."] },
    "seconde-section": { title: "Seconde section", items: ["Un point.", "Un autre point."] },
  },
}
const IDS = [1, 2, 3, 4, 5, 6].map((index) => `section-${index}`)
const LONG: PageText = {
  page_title: "Page longue",
  title: "Une page longue",
  updated_on: "2 octobre 2026",
  sections: Object.fromEntries(IDS.map((id) => [id, { title: `Titre ${id}`, paragraphs: [`Texte ${id}.`] }])),
}

describe("le gabarit des pages publiques", () => {
  it("le logo, le retour, un seul h1, une section par h2 ancré, sans sommaire ni date", async () => {
    const shown = await page(<TextPage text={SHORT} />)
    expect(shown.texts("title, h1")).toEqual(["Page courte · Lnclass", "Une page courte"])
    expect(shown.count("main .max-w-prose a[href='/'][aria-label='Lnclass, accueil'] img[src*=lnclass]")).toBe(1)
    expect(shown.links("nav a")).toEqual([["Accueil", "/"]])
    expect(shown.attributes("section", "aria-labelledby")).toEqual(shown.attributes("section > h2", "id"))
    expect(shown.texts("section[aria-labelledby=premiere-section] p")).toEqual(["Un premier paragraphe.", "Un second."])
    expect(shown.texts("section[aria-labelledby=seconde-section] li")).toEqual(["Un point.", "Un autre point."])
    expect(shown.count("h3, h4, nav[aria-label=Sommaire]")).toBe(0)
    expect(shown.html).not.toContain("Mis à jour le")
  })

  it("au-delà de cinq sections, un sommaire qui mène à chacune, et la date", async () => {
    const shown = await page(<TextPage text={LONG} />)
    expect(shown.attributes("nav[aria-label=Sommaire] ol > li > a", "href")).toEqual(IDS.map((id) => `#${id}`))
    expect(shown.attributes("h2", "id")).toEqual(IDS)
    expect(shown.texts("p.text-mute")).toEqual(["Mis à jour le 2 octobre 2026"])
  })
})

const TEXTS = {
  mission: [Mission, mission.communication.pages.mission],
  privacy: [Privacy, privacy.communication.pages.privacy],
  terms: [Terms, terms.communication.pages.terms],
  sales_terms: [SalesTerms, salesTerms.communication.pages.sales_terms],
} as const satisfies Record<string, readonly [() => ReactNode, PageText]>

describe("les quatre textes", () => {
  it.each(Object.entries(TEXTS))("%s : rendu en entier, sans section vide ni passage à compléter", async (_, [Screen, text]) => {
    const shown = await page(<Screen />)
    expect(shown.texts("h1")).toEqual([text.title])
    expect(shown.attributes("section", "aria-labelledby")).toEqual(Object.keys(text.sections))
    for (const { paragraphs = [], items = [] } of Object.values<PageText["sections"][string]>(text.sections)) {
      expect(paragraphs.length + items.length).toBeGreaterThan(0)
      for (const line of [...paragraphs, ...items]) expect(line).not.toMatch(/‹|›|juriste|à compléter|à valider/i)
    }
  })

  it("les conditions d'utilisation nomment les fiches de cours, de révision et les exercices, à leur date", async () => {
    const shown = await page(<Terms />)
    expect(shown.texts("section[aria-labelledby=contenu] p")[0]).toMatch(
      /^Les fiches de cours, fiches de révision et exercices sont publiés par Lnclass et lui appartiennent\./,
    )
    expect(shown.html).not.toMatch(/essentielle/i)
    expect(shown.html).toContain("Mis à jour le 24 décembre 2026")
  })
})

describe("/aide", () => {
  const visitor = () => page(<Help inShell={false} />)

  it("un visiteur : la page d'entrée, un seul h1, chaque question repliée", async () => {
    const shown = await visitor()
    expect(shown.texts("title, h1")).toEqual(["Questions fréquentes · Lnclass", "Questions fréquentes"])
    expect(shown.count("main#main")).toBe(0)
    expect(shown.count("a[aria-label='Lnclass, accueil'][href='/']")).toBe(1)
    expect(shown.links("nav a")).toEqual([["Accueil", "/"]])
    expect([shown.count("#help_questions details"), shown.count("#help_questions details[open]")]).toEqual([10, 0])
    expect(shown.texts("details > summary")[0]).toBe("J'ai oublié mon code secret, que faire ?")
  })

  it("les réponses parlent en médailles, jamais en notes ni en pourcentages, et expliquent « En retard »", async () => {
    const shown = await visitor()
    for (const [key, answer] of [
      ["badges", /au moins le Bronze.*Argent.*Or.*Diamant/],
      ["mastery", /Acquis dès l'Argent/],
      ["gaps", /Bronze ou Argent.*vise l'Or/],
      ["grade", /médaille.*bonnes réponses/],
      ["late", /Que veut dire « En retard » \?.*date limite.*toujours le faire/],
    ] as const)
      expect(shown.texts(`#help_question_${key}`)[0], key).toMatch(answer)
    expect(shown.texts("#help_questions")[0]).not.toMatch(/\d+\s*\/\s*20|%/)
  })

  it("connecté : le cadre de l'espace, le retour vers son accueil", async () => {
    const shown = await page(<Help inShell />, { user: user("student") })
    expect(shown.count("main#main")).toBe(1)
    expect(shown.count("nav")).toBeGreaterThanOrEqual(2)
    expect(shown.texts("h1")).toEqual(["Questions fréquentes"])
    expect(shown.links("main nav a")).toEqual([["Accueil", "/students"]])
    expect(shown.count("main a[aria-label='Lnclass, accueil']")).toBe(0)
    expect(shown.count("#help_questions details")).toBe(10)
  })

  it("« Vos données » seulement si une de ses pages est en ligne, en cibles de 48 px", async () => {
    expect((await page(<Help inShell={false} />, { publicPages: [] })).count("#help_your_data")).toBe(0)
    const shown = await visitor()
    expect(shown.links("#help_your_data a.min-h-tap")).toEqual([
      ["Protection des données", "/confidentialite"],
      ["Conditions d'utilisation", "/conditions-utilisation"],
    ])
  })
})

it("les liens des pages publiques : celles en ligne, parmi celles demandées, dans l'ordre du site", () => {
  const labels = (...given: Parameters<typeof publicPageLinks>) => publicPageLinks(...given).map(({ label, href }) => [label, href])
  expect(labels({ publicPages: [] })).toEqual([])
  const online = { publicPages: ["mission", "terms"] as const }
  expect(labels({ publicPages: [...online.publicPages] })).toEqual([
    ["Notre mission", "/mission"],
    ["Conditions d'utilisation", "/conditions-utilisation"],
  ])
  expect(labels({ publicPages: [...online.publicPages] }, ["terms", "privacy"])).toEqual([
    ["Conditions d'utilisation", "/conditions-utilisation"],
  ])
})
