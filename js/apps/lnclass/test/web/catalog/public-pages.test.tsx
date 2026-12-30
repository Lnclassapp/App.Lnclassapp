import { describe, expect, it } from "vitest"
import type { LevelPageModel, PublicGroupModel } from "#contracts/catalog/level-pages.ts"
import { type MaterialPageModel, publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import type { SeriesPageModel } from "#contracts/catalog/series-pages.ts"
import type { Role } from "#web/lib/shell.ts"
import { LevelPages } from "#web/screens/catalog/level-pages/index.tsx"
import { LevelPage } from "#web/screens/catalog/level-pages/show.tsx"
import { MaterialPage } from "#web/screens/catalog/material-pages/page.tsx"
import { MaterialShow } from "#web/screens/catalog/material-pages/show.tsx"
import { SeriesPage } from "#web/screens/catalog/series-pages/show.tsx"
import { page, user } from "../public-support.tsx"

const cards = (count: number, name = "Cours") => Array.from({ length: count }, (_, index) => ({ name: `${name} ${index}`, subtitle: null }))
const NAMES = { mathematiques: "Mathématiques", "physique-chimie": "Physique-Chimie", svt: "SVT", francais: "Français" }
const group = (slug: keyof typeof NAMES, count: number): PublicGroupModel => ({
  material: { slug, name: NAMES[slug] },
  count,
  cards: cards(Math.min(count, 6)),
})
const named = (slug: string, name: string) => ({ slug, name })
const [tle, third, d, c] = [named("tle", "Tle"), named("3eme", "3ème"), named("d", "D"), named("c", "C")]

const LEVELS = [
  { ...named("6eme", "6ème"), cycle: "first", count: 1, series: [] },
  { ...third, cycle: "first", count: 2, series: [] },
  { ...tle, cycle: "second", count: 1, series: ["A1", "A2", "C", "D"] },
]
const levels = (given = LEVELS) => <LevelPages canonical="https://lnclass.com/niveaux" levels={given} />
const level = (given: Partial<LevelPageModel> = {}) => (
  <LevelPage
    {...tle}
    canonical="https://lnclass.com/niveaux/tle"
    series={[]}
    groups={[group("mathematiques", 9), group("svt", 1)]}
    totalCount={10}
    {...given}
  />
)
const series = (given: Partial<SeriesPageModel> = {}) => (
  <SeriesPage
    canonical="https://lnclass.com/niveaux/tle/d"
    level={tle}
    series={d}
    siblings={[c]}
    groups={[group("mathematiques", 8)]}
    totalCount={8}
    common={false}
    {...given}
  />
)
const MATERIAL: MaterialPageModel = {
  canonical: "https://lnclass.com/matieres/mathematiques",
  material: named("mathematiques", "Mathématiques"),
  levels: [
    { ...third, count: 12 },
    { ...tle, count: 18 },
  ],
  selectedLevel: null,
  selectedSeries: null,
  groups: [
    { level: third, count: 12, cards: cards(12) },
    { level: tle, count: 18, cards: cards(12) },
  ],
  totalCount: 30,
  page: 1,
  pages: 2,
}
const material = (given: Partial<MaterialPageModel> = {}) => <MaterialShow model={{ ...MATERIAL, ...given }} />

describe("/niveaux", () => {
  it("CC-01 : les niveaux par cycle, leur compte et leurs séries", async () => {
    const shown = await page(levels())
    expect(shown.texts("title")).toEqual(["Les fiches de cours par niveau · Lnclass"])
    expect(shown.texts("h1, h2")).toEqual(["Les fiches de cours par niveau", "Premier cycle", "Second cycle"])
    expect(shown.links("#cycle_first li a")).toEqual([
      ["6ème1 fiche de cours", "/niveaux/6eme"],
      ["3ème2 fiches de cours", "/niveaux/3eme"],
    ])
    expect(shown.texts("#cycle_second #level_tle > span")).toEqual(["Tle", "1 fiche de cours", "Séries A1, A2, C, D"])
    expect(shown.meta("robots")).toBeNull()
  })

  it("CC-02 : sans cours, l'écran le dit et reste hors des moteurs de recherche", async () => {
    const shown = await page(levels([]))
    expect(shown.texts("#levels_empty")).toEqual(["Les fiches de cours arrivent bientôt."])
    expect(shown.count("#cycle_first, #cycle_second")).toBe(0)
    expect(shown.meta("robots")).toBe("noindex")
  })
})

describe("/niveaux/:slug", () => {
  it("CC-03, CC-04 : le résumé, les matières et leur lien filtré, « Voir les n » au-delà de six", async () => {
    const shown = await page(level())
    expect(shown.texts("h1")).toEqual(["Fiches de cours de Tle"])
    expect(shown.texts("main > p.text-mute")).toEqual(["10 fiches de cours publiées, en 2 matières."])
    expect(shown.attributes("#level_groups > section", "id")).toEqual(["group_mathematiques", "group_svt"])
    expect(shown.links("#group_mathematiques h2 a")).toEqual([["Mathématiques9 fiches de cours", "/matieres/mathematiques?niveau=tle"]])
    expect(shown.links("#group_mathematiques_more")).toEqual([["Voir les 9 fiches de cours", "/matieres/mathematiques?niveau=tle"]])
    expect([shown.count("#group_mathematiques li"), shown.count("#group_svt_more")]).toEqual([6, 0])
  })

  it("la description cite trois matières au plus", async () => {
    const groups = [group("mathematiques", 1), group("physique-chimie", 1), group("svt", 1)]
    const of = async (given: PublicGroupModel[]) => (await page(level({ groups: given }))).meta("description")
    expect(await of(groups)).toBe("Les fiches de cours de Tle sur Lnclass : Mathématiques, Physique-Chimie, SVT.")
    expect(await of([...groups, group("francais", 1)])).toBe(
      "Les fiches de cours de Tle sur Lnclass : Mathématiques, Physique-Chimie, SVT, ….",
    )
  })

  it("CC-05 : une pastille par série donnée", async () => {
    expect((await page(level({ series: [d] }))).links("#level_series a")).toEqual([["Tle D", "/niveaux/tle/d"]])
  })

  it("CC-06, CC-07 : une carte montre le nom et la description, sans lien ni bouton vers un contenu", async () => {
    const [first, second] = [
      { name: "Suites", subtitle: "Arithmétiques et géométriques" },
      { name: "Génétique", subtitle: " " },
    ]
    const shown = await page(level({ groups: [{ ...group("svt", 2), cards: [first, second] }], totalCount: 2 }))
    expect(shown.texts("article h3")).toEqual(["Suites", "Génétique"])
    expect(shown.texts("article p")).toEqual(["Arithmétiques et géométriques"])
    expect(shown.count("article a, article button, a[href^='/courses/'], a[href*='/essentials/'], a[href^='/exercises']")).toBe(0)
  })

  it("CC-20 : sans cours, l'écran propose les autres niveaux", async () => {
    const shown = await page(level({ groups: [], totalCount: 0 }))
    expect(shown.texts("#level_empty")[0]).toContain("Les fiches de cours de ce niveau arrivent bientôt.")
    expect(shown.links("#level_empty a")).toEqual([["Voir les autres niveaux", "/niveaux"]])
    expect(shown.meta("robots")).toBe("noindex")
    expect(shown.meta("description")).toBe("Les fiches de cours de Tle sur Lnclass : Aucune fiche de cours publiée pour l'instant..")
  })

  it("les balises de partage, dans l'ordre du blog, sur l'hôte canonique", async () => {
    const shown = await page(level())
    expect(shown.head()).toEqual([
      "description",
      "canonical",
      "og:site_name",
      "og:locale",
      "og:type",
      "og:title",
      "og:description",
      "og:url",
      "og:image",
      "og:image:width",
      "og:image:height",
      "og:image:alt",
    ])
    expect(shown.attributes("link[rel=canonical]", "href")).toEqual(["https://lnclass.com/niveaux/tle"])
    expect(shown.meta("og:url")).toBe("https://lnclass.com/niveaux/tle")
    expect(shown.meta("og:image")).toMatch(/^https:\/\/lnclass\.com\/images\/blog\/partage\.png/)
  })

  it("CC-23 : 200 cours publiés tiennent sous 150 Ko de HTML", async () => {
    const slugs = ["mathematiques", "physique-chimie", "svt", "francais"] as const
    const groups = Array.from({ length: 7 }, (_, index) => group(slugs[index % 4] ?? "svt", 29))
    expect((await page(level({ groups, totalCount: 203 }))).html.length).toBeLessThan(150 * 1024)
  })
})

describe("/niveaux/:niveau/:serie", () => {
  it("CC-14, CC-16, CC-17 : la série active sans lien, les autres, et la matière filtrée", async () => {
    const shown = await page(series())
    expect(shown.texts("title, h1")).toEqual(["Fiches de cours de Tle D · Lnclass", "Fiches de cours de Tle D"])
    expect(shown.texts("main > p.text-mute")).toEqual(["8 fiches de cours publiées, en 1 matière."])
    expect(shown.texts("#series_siblings span[aria-current=page]")).toEqual(["Tle D"])
    expect(shown.links("#series_siblings a")).toEqual([["Tle C", "/niveaux/tle/c"]])
    expect(shown.links("#group_mathematiques_more")).toEqual([["Voir les 8 fiches de cours", "/matieres/mathematiques?niveau=tle&serie=d"]])
    expect(shown.links("main nav:first-child a")).toEqual([["Tle", "/niveaux/tle"]])
    expect(shown.meta("description")).toBe("Les fiches de cours de Tle D sur Lnclass : Mathématiques.")
  })

  it("les cours communs se disent dans le résumé", async () => {
    expect((await page(series({ common: true }))).texts("main > p.text-mute")).toEqual([
      "8 fiches de cours publiées, en 1 matière, dont les fiches de cours communes à toutes les séries de Tle.",
    ])
  })

  it("CC-18 : sans cours, l'écran renvoie au niveau", async () => {
    const shown = await page(series({ groups: [], siblings: [], totalCount: 0 }))
    expect(shown.texts("#series_empty")[0]).toContain("Les fiches de cours de Tle D arrivent bientôt.")
    expect(shown.links("#series_empty a")).toEqual([["Voir la Tle", "/niveaux/tle"]])
    expect(shown.meta("robots")).toBe("noindex")
  })
})

describe("/matieres/:slug", () => {
  it("CC-09, CC-11 : les niveaux titrés, les pastilles, et la page suivante à la fin", async () => {
    const shown = await page(material())
    expect(shown.texts("title, h1")).toEqual(["Fiches de cours de Mathématiques · Lnclass", "Mathématiques"])
    expect(shown.texts("#material_groups > section h2")).toEqual(["3ème12 fiches de cours", "Tle18 fiches de cours"])
    expect(shown.links("#material_levels a")).toEqual([
      ["Tous les niveaux", "/matieres/mathematiques"],
      ["3ème · 12", "/matieres/mathematiques?niveau=3eme"],
      ["Tle · 18", "/matieres/mathematiques?niveau=tle"],
    ])
    expect(shown.attributes("#material_levels a", "aria-label")).toEqual([null, "3ème, 12 fiches de cours", "Tle, 18 fiches de cours"])
    expect(shown.texts("#material_levels a[aria-current=page]")).toEqual(["Tous les niveaux"])
    expect(shown.links("#material_courses_page_2 a")).toEqual([
      ["Afficher plus de fiches de cours", "/matieres/mathematiques?after_level=tle&page=2"],
    ])
    expect(shown.links("main nav:first-child a")).toEqual([["Les fiches de cours par niveau", "/niveaux"]])
  })

  it("CC-10, CC-17 : filtrée, elle nomme le niveau et la série, et garde ses filtres à la page suivante", async () => {
    const byLevel = await page(material({ selectedLevel: third, groups: MATERIAL.groups.slice(0, 1), pages: 1 }))
    expect(byLevel.texts("title, h1")).toEqual(["Mathématiques en 3ème · Lnclass", "Mathématiques en 3ème"])
    expect(byLevel.count("#material_groups section")).toBe(0)
    expect(byLevel.links("main nav:first-child a")).toEqual([["3ème", "/niveaux/3eme"]])
    const bySeries = await page(material({ selectedLevel: tle, selectedSeries: d, groups: MATERIAL.groups.slice(1) }))
    expect(bySeries.texts("h1")).toEqual(["Mathématiques en Tle D"])
    expect(bySeries.texts("#material_levels a[aria-current=page]")).toEqual(["Tle · 18"])
    expect(bySeries.links("main nav:first-child a")).toEqual([["Tle D", "/niveaux/tle/d"]])
    expect(bySeries.attributes("#material_courses_page_2 a", "href")).toEqual([
      "/matieres/mathematiques?after_level=tle&niveau=tle&page=2&serie=d",
    ])
  })

  it("CC-11 : la suite ne répète pas le titre du dernier niveau, un niveau inconnu n'en a pas", async () => {
    const next = { ...MATERIAL, page: 2, groups: [{ level: tle, count: 18, cards: cards(6) }] }
    const nested = await page(<MaterialPage page={next} nested after="tle" />)
    expect([nested.count("article"), nested.count("section"), nested.count("div.mt-3")]).toEqual([6, 0, 1])
    expect((await page(<MaterialPage page={next} nested after="3eme" />)).attributes("section", "class")).toEqual(["pt-8"])
    expect((await page(<MaterialPage page={next} />)).texts("section h2")).toEqual(["Tle18 fiches de cours"])
    const unknown = { ...next, groups: [{ level: { slug: "2nde", name: null }, count: null, cards: cards(1) }] }
    expect((await page(<MaterialPage page={unknown} />)).count("section")).toBe(0)
  })

  it("CC-13 : sans cours, ni pastilles ni moteur de recherche", async () => {
    const shown = await page(material({ totalCount: 0, levels: [], groups: [], pages: 1 }))
    expect(shown.texts("#material_empty")[0]).toContain("Les fiches de cours de cette matière arrivent bientôt.")
    expect(shown.links("#material_empty a")).toEqual([["Voir les niveaux", "/niveaux"]])
    expect([shown.count("#material_levels"), shown.meta("robots")]).toEqual([0, "noindex"])
  })

  it("les adresses gardent l'ordre alphabétique de Rails, sans paramètre vide", () => {
    expect(publicMaterialPath("svt", { serie: null, page: 2, niveau: "tle", after_level: "3eme" })).toBe(
      "/matieres/svt?after_level=3eme&niveau=tle&page=2",
    )
  })
})

describe("les invitations et le cadre (CC-08)", () => {
  const screens = { levels: levels(), level: level(), series: series(), material: material() }

  it.each(Object.entries(screens))("%s : un visiteur crée son compte élève ou se connecte", async (_, screen) => {
    const shown = await page(screen)
    expect(shown.links("main [id*=_cta] a").slice(0, 2)).toEqual([
      ["Créer mon compte élève", "/student-signup"],
      ["J'ai déjà un compte", "/login"],
    ])
    expect(shown.links("header a")).toEqual([
      ["Lnclass", "/"],
      ["Se connecter", "/login"],
    ])
  })

  it.each<[Role, string]>([
    ["student", "Voir mes fiches de cours"],
    ["teacher", "Ouvrir le catalogue"],
    ["team", "Ouvrir le catalogue"],
    ["school_admin", "Ouvrir le catalogue"],
  ])("%s connecté : « %s »", async (role, label) => {
    const shown = await page(level(), { user: user(role) })
    expect(shown.links("#level_cta_top a, #level_cta_bottom a")).toEqual(Array(2).fill([label, "/courses"]))
    expect(shown.count("a[href='/student-signup']")).toBe(0)
    expect(shown.links("header a")[1]).toEqual(["Mon espace", "/"])
  })

  it("le pied de page : le catalogue, le blog s'il existe, puis les pages en ligne", async () => {
    const pages = [
      ["Notre mission", "/mission"],
      ["Protection des données", "/confidentialite"],
      ["Conditions d'utilisation", "/conditions-utilisation"],
      ["Conditions de vente", "/conditions-vente"],
    ]
    const catalog = ["Les fiches de cours par niveau", "/niveaux"]
    expect((await page(level())).links("footer a")).toEqual([catalog, ...pages])
    expect((await page(level(), { blog: true })).links("footer a")).toEqual([catalog, ["Blog", "/blog"], ...pages])
  })
})
