import { expect, it } from "vitest"
import type { ArticleCardModel, ArticleModel, ArticlesModel } from "#contracts/communication/articles.ts"
import { Articles } from "#web/screens/communication/articles/index.tsx"
import { ArticleScreen } from "#web/screens/communication/articles/show.tsx"
import { page } from "../public-support.tsx"

const HOST = "https://lnclass.com"
const DESCRIPTION = "Conseils de révision, préparation du BEPC et du BAC, nouveautés : les articles de l'équipe Lnclass."
const cover = { publicId: "couv1", alt: "Une élève qui révise", width: 64, height: 48 }
const card = (attributes: Partial<ArticleCardModel> = {}): ArticleCardModel => ({
  slug: "reviser-le-bepc",
  title: "Réviser le BEPC en 4 semaines",
  excerpt: "Un plan simple, semaine après semaine.",
  publishedOn: "2026-10-05",
  cover: null,
  ...attributes,
})
const list = (model: Partial<ArticlesModel> = {}) =>
  page(<Articles model={{ rows: [card()], page: 1, pages: 1, canonical: `${HOST}/blog`, ...model }} />)
const article = (attributes: Partial<ArticleModel> = {}) =>
  page(
    <ArticleScreen
      model={{
        slug: "reviser-le-bepc",
        title: "Réviser le BEPC en 4 semaines",
        excerpt: "Un plan simple.",
        status: "published",
        publishedOn: "2026-10-05",
        authorName: null,
        cover: null,
        body: "<div>Commencez par les mathématiques.</div>",
        canonical: `${HOST}/blog/reviser-le-bepc`,
        ...attributes,
      }}
    />,
  )
type Page = Awaited<ReturnType<typeof page>>
/** Les balises de partage : [nom, valeur], dans l'ordre. */
const tags = (screen: Page): (readonly [string, string | null])[] => {
  const contents = screen.attributes("meta[name], meta[property], link[rel=canonical]", "content")
  const [address = null] = screen.attributes("link[rel=canonical]", "href")
  return screen.head().map((name, index) => [name ?? "", name === "canonical" ? address : (contents[index] ?? null)] as const)
}
const DEFAULT_IMAGE = [
  ["og:image", `${HOST}/images/blog/partage.png?v=test`],
  ["og:image:width", "1200"],
  ["og:image:height", "630"],
  ["og:image:alt", "Logo de Lnclass"],
]

it("BL-06 : sans article publié, l'état vide, sans liste ni pagination", async () => {
  const screen = await list({ rows: [] })
  expect(screen.texts("title")).toEqual(["Blog · Lnclass"])
  expect(screen.texts("main.bg-paper > div.max-w-prose > h1#blog_title")).toEqual(["Blog"])
  const [empty] = screen.texts("#blog_empty")
  expect(empty).toContain("Aucun article pour le moment")
  expect(empty).toContain("Revenez bientôt : les premiers articles arrivent.")
  expect(screen.links("#blog_empty a")).toEqual([["Découvrir Lnclass", "/"]])
  expect(screen.count("ol#blog_articles, a[rel=next], a[rel=prev]")).toBe(0)
})

it("la liste : le logo, « Accueil » et un seul h1, sans le cadre connecté", async () => {
  const screen = await list()
  expect([screen.count("h1"), screen.count("main"), screen.count("main#main")]).toEqual([1, 1, 0])
  expect(screen.count("a[aria-label='Lnclass, accueil'][href='/'] img[alt='']")).toBe(1)
  expect(screen.links("nav a[href='/']")).toEqual([["Accueil", "/"]])
})

it("BL-01 : une carte montre le titre, son seul lien, le résumé, la date et la couverture", async () => {
  const screen = await list({ rows: [card({ cover })] })
  expect(screen.count("ol#blog_articles[aria-labelledby=blog_title] > li")).toBe(1)
  const root = "li #blog_article_reviser-le-bepc.relative"
  expect(screen.links(`${root} a`)).toEqual([["Réviser le BEPC en 4 semaines", "/blog/reviser-le-bepc"]])
  expect(screen.count(`${root} h2 a`)).toBe(1)
  expect(screen.texts(`${root} p`)).toEqual(["Un plan simple, semaine après semaine.", "Publié le 5 octobre 2026"])
  expect(screen.count(`${root} time[datetime='2026-10-05']`)).toBe(1)
  expect(screen.count(`${root} img[src='/blog/images/couv1'][alt=''][width='64'][height='48'][loading=eager]`)).toBe(1)
})

it("BL-01 : dix cartes, une seule image immédiate, deux pages reliées", async () => {
  const rows = Array.from({ length: 10 }, (_, index) => card({ slug: `a-${index}`, title: `Article ${11 - index}`, cover }))
  const first = await list({ rows, pages: 2 })
  expect(first.texts("ol#blog_articles h2 a").slice(0, 2)).toEqual(["Article 11", "Article 10"])
  expect(first.count("ol#blog_articles li:first-child img[loading=eager]")).toBe(1)
  expect(first.count("ol#blog_articles img[loading=lazy]")).toBe(9)
  expect([first.count("a[rel=next][href$='?page=2']"), first.count("a[rel=prev]")]).toEqual([1, 0])

  const second = await list({ page: 2, pages: 2, canonical: `${HOST}/blog?page=2` })
  expect(second.texts("title")).toEqual(["Blog, page 2 · Lnclass"])
  expect([second.count("a[rel=prev][href$='?page=1']"), second.count("a[rel=next]")]).toEqual([1, 0])
  expect(second.attributes("link[rel=canonical]", "href")).toEqual([`${HOST}/blog?page=2`])
  expect(second.meta("og:url")).toBe(`${HOST}/blog?page=2`)
})

it("BL-03 : la liste porte ses balises de partage, avec l'image par défaut, sur l'hôte canonique", async () => {
  expect(tags(await list())).toEqual([
    ["description", DESCRIPTION],
    ["canonical", `${HOST}/blog`],
    ["og:site_name", "Lnclass"],
    ["og:locale", "fr_FR"],
    ["og:type", "website"],
    ["og:title", "Le blog de Lnclass"],
    ["og:description", DESCRIPTION],
    ["og:url", `${HOST}/blog`],
    ...DEFAULT_IMAGE,
  ])
  expect((await list({ canonical: "https://www.lnclass.com/blog" })).meta("og:image")).toMatch(/^https:\/\/www\.lnclass\.com\//)
})

it("BL-02 : un article : logo, « Blog », un h1, signature, date, texte, suite de la lecture", async () => {
  const screen = await article()
  expect(screen.texts("title")).toEqual(["Réviser le BEPC en 4 semaines · Lnclass"])
  expect([screen.count("h1"), screen.count("main#main"), screen.count("#article_status_banner, figure.mb-8")]).toEqual([1, 0, 0])
  expect(screen.count("a[aria-label='Lnclass, accueil'][href='/']")).toBe(1)
  expect(screen.links("nav:not(#article_next) a")).toEqual([["Blog", "/blog"]])
  expect(screen.texts("article[aria-labelledby=article_title] h1#article_title")).toEqual(["Réviser le BEPC en 4 semaines"])
  expect(screen.texts("p#article_byline")).toEqual(["L'équipe Lnclass · Publié le 5 octobre 2026"])
  expect(screen.count("p#article_byline time[datetime='2026-10-05']")).toBe(1)
  expect(screen.texts("#article_body > .trix-content")).toEqual(["Commencez par les mathématiques."])
  expect(screen.links("nav#article_next[aria-label='Suite de la lecture'] a")).toEqual([
    ["Découvrir Lnclass", "/"],
    ["Tous les articles", "/blog"],
  ])
  expect(screen.texts("main")[0]).not.toContain("Un plan simple.")
})

it("BL-18 : l'article signé de son auteur porte son nom", async () => {
  expect((await article({ authorName: "Aya Bamba" })).texts("p#article_byline")).toEqual(["Aya Bamba · Publié le 5 octobre 2026"])
})

it("BL-03, BL-14 : les balises d'un article ; sa couverture servie par Lnclass, sinon l'image par défaut", async () => {
  const screen = await article({ cover })
  const url = `${HOST}/blog/reviser-le-bepc`
  expect(tags(screen)).toEqual([
    ["description", "Un plan simple."],
    ["canonical", url],
    ["og:site_name", "Lnclass"],
    ["og:locale", "fr_FR"],
    ["og:type", "article"],
    ["og:title", "Réviser le BEPC en 4 semaines"],
    ["og:description", "Un plan simple."],
    ["og:url", url],
    ["og:image", `${HOST}/blog/images/couv1`],
    ["og:image:width", "64"],
    ["og:image:height", "48"],
    ["og:image:alt", "Une élève qui révise"],
    ["article:published_time", "2026-10-05"],
  ])
  expect(
    screen.count(
      "article figure.mb-8 img[src='/blog/images/couv1'][alt='Une élève qui révise'][width='64'][height='48'][loading=eager][fetchpriority=high][decoding=async]",
    ),
  ).toBe(1)
  expect(tags(await article()).slice(8, 12)).toEqual(DEFAULT_IMAGE)
})

it.each([
  ["draft", null, "Brouillon", "Visible par l'équipe seulement."],
  ["archived", "2026-10-05", "Archivé", "Retiré du blog : les visiteurs ne le voient plus."],
] as const)("l'aperçu d'un article « %s » : bandeau, noindex, sans balise de partage", async (status, publishedOn, badge, hint) => {
  const screen = await article({ status, publishedOn, cover })
  expect(screen.texts("p#article_status_banner")).toEqual([`${badge}${hint}`])
  expect(tags(screen)).toEqual([["robots", "noindex, nofollow"]])
  expect(screen.count("#article_byline time")).toBe(publishedOn ? 1 : 0)
})

it("BL-05 : un article retiré dit « Cet article n'est plus disponible », avec un lien vers le blog", async () => {
  const screen = await page(<ArticleScreen model={{ failed: true }} />)
  expect(screen.texts("title")).toEqual(["Article indisponible · Lnclass"])
  expect(tags(screen)).toEqual([["robots", "noindex, nofollow"]])
  expect(screen.texts("section#article_gone h1")).toEqual(["Cet article n'est plus disponible"])
  expect(screen.texts("section#article_gone p")).toEqual(["Il a été retiré du blog de Lnclass."])
  expect(screen.links("section#article_gone a")).toEqual([["Tous les articles", "/blog"]])
  expect([screen.count("h1"), screen.count("a[aria-label='Lnclass, accueil'][href='/']")]).toEqual([1, 1])
})
