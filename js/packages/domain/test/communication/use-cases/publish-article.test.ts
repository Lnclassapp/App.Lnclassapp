import { beforeEach, expect, test } from "vitest"
import type { ArticleFields } from "../../../src/communication/entities/article.ts"
import { ArticleImage } from "../../../src/communication/entities/article-image.ts"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import { PublishArticle } from "../../../src/communication/use-cases/publish-article.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeArticles, FakeAuditLog, FakeTransaction, refusal, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 12, 8)
const FIRST_PUBLISHED = utc(2026, 10, 5, 9)
const ADMIN = actor("team", 2, { teamRole: "admin" })
const CONFLICT = { code: "conflict", errors: { base: ["transition_not_allowed"] } }

const article = (id: number, fields: Partial<ArticleFields> = {}): ArticleFields => ({
  id,
  publicId: `art0000000000${id}`,
  slug: `article-${id}`,
  title: "Réviser le BEPC",
  excerpt: "Un plan semaine par semaine.",
  body: "<div>Commencez par les maths.</div>",
  signature: "team",
  status: "draft",
  ...fields,
})
const image = (publicId: string, alt: string | null = null) => new ArticleImage({ publicId, alt })
const setup = () => ({
  articles: new FakeArticles(
    article(1),
    article(2, { excerpt: null }),
    article(3, {
      cover: image("cov00000000001"),
      coverAlt: "Des élèves",
      images: [image("img00000000001", "Une salle"), image("img00000000002")],
    }),
    article(4, { status: "archived", publishedAt: FIRST_PUBLISHED, archivedAt: utc(2026, 10, 8) }),
    article(5, { status: "published", publishedAt: FIRST_PUBLISHED }),
    article(6, { cover: image("cov00000000006"), coverAlt: " " }),
    article(7, { images: Array.from({ length: ArticleImage.MAX_PER_ARTICLE + 1 }, (_, index) => image(`img7${index}`, "Image")) }),
  ),
  auditLog: new FakeAuditLog(),
  transaction: new FakeTransaction(),
})
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})
const publish = (publicId: string, by: typeof ADMIN | null = ADMIN) =>
  new PublishArticle({ ...s, articles: s.articles.port, policy: new ManageArticlesPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    publicId,
  })

test("BL-07 : un brouillon complet est publié et relu ; article.published au journal, dans une transaction", async () => {
  expect(unwrap(await publish("art00000000001"))).toMatchObject({ status: "published", publishedAt: NOW })
  expect(s.articles.transitions).toEqual([[1, "published", NOW]])
  expect(s.auditLog.entries).toEqual([
    {
      action: "article.published",
      actorId: 2,
      subjectType: "Article",
      subjectId: 1,
      metadata: { public_id: "art00000000001", from: "draft", republished: false },
      at: NOW,
    },
  ])
  expect(s.transaction.calls).toBe(1)
})

test.each([
  ["BL-09 : sans résumé", 2, { excerpt: ["blank"] }],
  ["BL-13 : une image du texte sans texte de remplacement", 3, { "image_alts.img00000000002": [{ code: "image_alt_blank", number: 2 }] }],
  ["BL-13 : une couverture sans texte de remplacement", 6, { cover_alt: ["blank"] }],
  ["plus de 10 images dans le texte", 7, { body: [{ code: "too_many_images", count: 10 }] }],
])("%s : invalid nommant le champ ; il reste brouillon, rien au journal", async (_case, id, errors) => {
  expect(refusal(await publish(`art0000000000${id}`))).toEqual({ code: "invalid", errors })
  expect(s.articles.transitions).toEqual([])
  expect(s.articles.live(id).status).toBe("draft")
  expect(s.auditLog.entries).toEqual([])
})

test("BL-11 : un article archivé remis en ligne garde sa date de publication ; le journal dit republished", async () => {
  expect(unwrap(await publish("art00000000004"))).toMatchObject({ status: "published", publishedAt: FIRST_PUBLISHED, archivedAt: null })
  expect(s.auditLog.entries.map(({ metadata }) => metadata)).toEqual([{ public_id: "art00000000004", from: "archived", republished: true }])
})

test("un article déjà publié : conflict avant toute transaction, rien n'est écrit", async () => {
  expect(refusal(await publish("art00000000005"))).toEqual(CONFLICT)
  expect(s.articles.transitions).toEqual([])
  expect(s.auditLog.entries).toEqual([])
  expect(s.transaction.calls).toBe(0)
})

test("BL-08 : hors de l'équipe admin ou content : forbidden ; un article inconnu : not_found", async () => {
  expect(codeOf(await publish("art00000000001", actor("team", 3, { teamRole: "field" })))).toBe("forbidden")
  expect(codeOf(await publish("inconnu", null))).toBe("forbidden")
  expect(codeOf(await publish("inconnu"))).toBe("not_found")
  expect(s.articles.transitions).toEqual([])
})

test("deux publications simultanées : la seconde, qui a lu le brouillon, reçoit conflict ; un seul geste au journal", async () => {
  s.articles.readBeforeWrites()

  expect(codeOf(await publish("art00000000001"))).toBe("ok")
  expect(refusal(await publish("art00000000001"))).toEqual(CONFLICT)
  expect(s.articles.transitions).toEqual([[1, "published", NOW]])
  expect(s.auditLog.entries.map(({ action }) => action)).toEqual(["article.published"])
})
