import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ArticleDetailQuery } from "#server/infrastructure/communication/queries/article-detail-query.ts"
import { PublishedArticlesQuery } from "#server/infrastructure/communication/queries/published-articles-query.ts"
import { SitemapQuery } from "#server/infrastructure/communication/queries/sitemap-query.ts"
import { TeamArticlesQuery } from "#server/infrastructure/communication/queries/team-articles-query.ts"
import { createArticle, createArticleImage, testStorage } from "../repositories/support.ts"
import { at, DAY, database, HOUR, MINUTE, pick, queriesOf, shift, teamMember, update } from "./support.ts"

database()
testStorage()
const NOW = at(11, 16, 12)
const [detail, published, sitemap, team] = [
  new ArticleDetailQuery(),
  new PublishedArticlesQuery(),
  new SitemapQuery(),
  new TeamArticlesQuery(),
]

type Columns = Parameters<typeof createArticle>[0]
/** Les articles d'un même auteur, publiés sauf avis contraire. */
async function author() {
  const aya = await teamMember({ team_role: "content", first_name: "Aya", last_name: "Bamba" })
  return { aya, article: (columns: Columns = {}) => createArticle({ author_id: aya.id, ...columns }) }
}

test(
  "fiche d'un article : ses textes, sa couverture, son jour de parution et son corps, en une requête",
  inRollback(async () => {
    const { article } = await author()
    const cover = await createArticleImage()
    const row = await article({
      title: "Réviser le BEPC",
      excerpt: "Un plan simple.",
      cover_image_id: cover.id,
      cover_alt: "Une élève qui révise",
      published_at: at(10, 5, 23, 30),
      body: "<div>Quatre semaines suffisent.</div>",
    })

    const { result, statements } = await queriesOf(() => detail.call({ slug: row.slug }))
    expect(statements).toHaveLength(1)
    expect(result).toEqual({
      id: row.id,
      slug: row.slug,
      title: "Réviser le BEPC",
      excerpt: "Un plan simple.",
      status: "published",
      publishedOn: "2026-10-05",
      authorName: null,
      cover: { publicId: cover.public_id, alt: "Une élève qui révise", width: 64, height: 48 },
      body: expect.stringContaining("Quatre semaines suffisent."),
    })
    expect(await detail.call({ slug: "inconnu" })).toBeNull()
  }),
)

test(
  "un brouillon se lit sans date ni couverture ; un archivé garde son premier jour ; sans ligne de texte, pas de corps",
  inRollback(async () => {
    const { article } = await author()
    const draft = await article({ status: "draft", excerpt: null, published_at: null })
    const archived = await article({ status: "archived", published_at: at(9, 1, 10) })

    expect(await detail.call({ slug: draft.slug })).toMatchObject({ status: "draft", publishedOn: null, cover: null, excerpt: null })
    expect(await detail.call({ slug: archived.slug })).toMatchObject({ status: "archived", publishedOn: "2026-09-01" })
    await db().deleteFrom("action_text_rich_texts").where("record_id", "=", draft.id).execute()
    expect((await detail.call({ slug: draft.slug }))?.body).toBeNull()
  }),
)

test(
  "BL-18 : le nom de l'auteur, seulement pour un article signé de lui et tant qu'il n'est pas anonymisé",
  inRollback(async () => {
    const { aya, article } = await author()
    const [signed, unsigned] = [await article({ signature: "author" }), await article({ signature: "team" })]
    const names = async () => [
      (await detail.call({ slug: signed.slug }))?.authorName,
      (await detail.call({ slug: unsigned.slug }))?.authorName,
    ]

    expect(await names()).toEqual(["Aya Bamba", null])
    await update("users", aya.id, { anonymized_at: NOW })
    expect(await names()).toEqual([null, null])
  }),
)

test(
  "BL-01 : la liste publique, slug, titre, extrait, jour et couverture ; sans couverture, pas d'image ; deux requêtes",
  inRollback(async () => {
    const { article } = await author()
    const cover = await createArticleImage()
    const row = await article({
      title: "Réviser",
      excerpt: "Un plan simple.",
      published_at: at(10, 5, 23, 30),
      cover_image_id: cover.id,
      cover_alt: "Une élève",
    })
    await article({ title: "Sans couverture", published_at: at(10, 1) })

    const { result, statements } = await queriesOf(() => published.call({ page: 1 }))
    expect(statements).toHaveLength(2)
    expect(result.rows[0]).toEqual({
      slug: row.slug,
      title: "Réviser",
      excerpt: "Un plan simple.",
      publishedOn: "2026-10-05",
      cover: { publicId: cover.public_id, alt: "Une élève", width: 64, height: 48 },
    })
    expect(result.rows[1]?.cover).toBeNull()
  }),
)

test(
  "BL-05, BL-06, BL-19 : ni brouillon ni archivé dans la liste, le plan du site ou isAny, chacun en une requête",
  inRollback(async () => {
    const { article } = await author()
    await article({ status: "draft" })
    await article({ status: "archived" })
    const any = await queriesOf(() => published.isAny())
    expect([any.result, any.statements.length]).toEqual([false, 1])
    expect(await sitemap.call()).toEqual([])
    expect(await published.call({ page: 1 })).toEqual({ rows: [], page: 1, pages: 1 })

    const online = await article({ title: "En ligne" })
    expect(await published.isAny()).toBe(true)
    expect(pick((await published.call({ page: 1 })).rows, "slug")).toEqual([online.slug])
    expect(await published.call({ page: 3 })).toEqual({ rows: [], page: 3, pages: 1 })
    const map = await queriesOf(() => sitemap.call())
    expect([pick(map.result, "slug"), map.statements.length]).toEqual([[online.slug], 1])
  }),
)

test(
  "BL-01 : le plus récent d'abord ; à la même heure, le dernier créé d'abord",
  inRollback(async () => {
    const { article } = await author()
    const same = at(10, 3, 9)
    await article({ title: "Plus ancien", published_at: at(9, 1, 9) })
    await article({ title: "Même heure, créé avant", published_at: same })
    await article({ title: "Même heure, créé après", published_at: same })
    await article({ title: "Plus récent", published_at: at(10, 4, 7) })

    const expected = ["Plus récent", "Même heure, créé après", "Même heure, créé avant", "Plus ancien"]
    expect(pick((await published.call({ page: 1 })).rows, "title")).toEqual(expected)
  }),
)

test(
  "BL-01 : dix articles par page",
  inRollback(async () => {
    const { article } = await author()
    for (let index = 1; index <= 11; index++) await article({ title: `Article ${index}`, published_at: at(9, index, 8) })

    const first = await published.call({ page: 1 })
    expect([PublishedArticlesQuery.PER_PAGE, first.page, first.pages]).toEqual([10, 1, 2])
    expect(pick(first.rows, "title")).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((index) => `Article ${index}`))
    const second = await published.call({ page: 2 })
    expect([pick(second.rows, "title"), second.page, second.pages]).toEqual([["Article 1"], 2, 2])
  }),
)

test(
  "BL-19 : le plan du site, la parution la plus récente d'abord, avec la date de dernière modification",
  inRollback(async () => {
    const { article } = await author()
    await article({ slug: "reviser-le-bac", published_at: at(9, 1, 8), updated_at: at(9, 25, 10, 30) })
    await article({ slug: "la-rentree", published_at: at(9, 20, 8), updated_at: at(9, 21, 9) })

    expect(await sitemap.call()).toEqual([
      { slug: "la-rentree", updatedAt: at(9, 21, 9) },
      { slug: "reviser-le-bac", updatedAt: at(9, 25, 10, 30) },
    ])
  }),
)

test(
  "l'équipe voit tous les états, le dernier modifié d'abord, avec dates, signature, lectures et nom réel de l'auteur",
  inRollback(async () => {
    const { article } = await author()
    const draft = await article({ status: "draft", title: "Brouillon", published_at: null, updated_at: shift(NOW, -DAY) })
    const online = await article({
      title: "Publié",
      signature: "author",
      published_at: at(10, 5, 9),
      updated_at: shift(NOW, -HOUR),
      reads_count: 12,
    })
    const archivedAt = at(11, 1)
    await article({ status: "archived", title: "Archivé", archived_at: archivedAt, updated_at: shift(NOW, -3 * DAY), reads_count: 3 })

    const page = await team.call()
    expect([page.totalCount, page.page, page.pages]).toEqual([3, 1, 1])
    expect(page.rows[0]).toEqual({
      publicId: online.public_id,
      slug: online.slug,
      title: "Publié",
      status: "published",
      signature: "author",
      authorName: "Aya Bamba",
      publishedAt: at(10, 5, 9),
      archivedAt: null,
      updatedAt: shift(NOW, -HOUR),
      readsCount: 12,
    })
    expect(page.rows[1]).toMatchObject({ publicId: draft.public_id, publishedAt: null, signature: "team", authorName: "Aya Bamba" })
    expect(page.rows[2]).toMatchObject({ title: "Archivé", archivedAt, readsCount: 3 })
    expect(await team.find({ publicId: draft.public_id })).toEqual(page.rows[1])
    expect(await team.find({ publicId: "inconnu" })).toBeNull()
  }),
)

test(
  "20 articles de l'équipe par page ; une page hors bornes ou illisible revient dans les bornes",
  inRollback(async () => {
    expect(await team.call()).toEqual({ rows: [], totalCount: 0, page: 1, pages: 1 })
    const { article } = await author()
    for (let index = 0; index < 21; index++)
      await article({ status: "draft", title: `Article ${index}`, updated_at: shift(NOW, -index * MINUTE) })

    const first = await team.call()
    expect([first.totalCount, first.pages, first.rows.length]).toEqual([21, 2, 20])
    expect([first.rows[0]?.title, first.rows[19]?.title]).toEqual(["Article 0", "Article 19"])
    const second = await team.call({ page: "2" })
    expect([second.page, pick(second.rows, "title")]).toEqual([2, ["Article 20"]])
    for (const [page, given] of [
      ["99", 2],
      ["abc", 1],
      [["2"], 1],
    ] as const)
      expect((await team.call({ page })).page).toBe(given)
  }),
)
