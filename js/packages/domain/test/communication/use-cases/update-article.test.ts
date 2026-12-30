import { beforeEach, expect, test } from "vitest"
import { ArticleInput } from "../../../src/communication/dtos/article-input.ts"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import { UpdateArticle } from "../../../src/communication/use-cases/update-article.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, contentTeam, FakeArticles, FakeAuditLog, FakeTransaction, refusal, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 6, 14)

const setup = () => ({
  articles: new FakeArticles(
    ...(["draft", "published", "archived"] as const).map((status, index) => ({
      id: index + 1,
      publicId: `art0000000000${index + 1}`,
      slug: `article-${status}`,
      title: "Ancien titre",
      excerpt: "Le résumé.",
      body: "<div>Le texte.</div>",
      signature: "team",
      status,
    })),
  ),
  auditLog: new FakeAuditLog(),
  transaction: new FakeTransaction(),
})
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})
type Fields = ConstructorParameters<typeof ArticleInput>[0]
const update = (publicId: string, fields: Fields = {}, by: ReturnType<typeof actor> | null = contentTeam()) =>
  new UpdateArticle({ ...s, articles: s.articles.port, policy: new ManageArticlesPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    publicId,
    dto: new ArticleInput({
      title: "Réviser le BEPC",
      excerpt: "Un plan semaine par semaine.",
      body: "<div>Commencez par les maths.</div>",
      signature: "author",
      ...fields,
    }),
  })
const image = (number: number, alt: string | null) => ({ publicId: `img0000000000${number}`, sgid: `s${number}`, url: `/u${number}`, alt })

test("BL-07 : un brouillon modifié garde son état ; article.updated au journal, dans une transaction", async () => {
  expect(unwrap(await update("art00000000001"))).toMatchObject({ title: "Réviser le BEPC", status: "draft", slug: "article-draft" })
  expect(s.articles.updates).toMatchObject([{ id: 1, dto: { signature: "author" }, at: NOW }])
  expect(s.auditLog.entries).toEqual([
    {
      action: "article.updated",
      actorId: 7,
      subjectType: "Article",
      subjectId: 1,
      metadata: { public_id: "art00000000001", status: "draft" },
      at: NOW,
    },
  ])
  expect(s.transaction.calls).toBe(1)
})

test("un brouillon s'enregistre incomplet : sans résumé, sans texte, image sans texte de remplacement", async () => {
  expect(codeOf(await update("art00000000001", { excerpt: "", body: "", images: [image(1, null)] }))).toBe("ok")
  expect(s.articles.updates).toHaveLength(1)
})

test.each<[string, Fields, Record<string, unknown>]>([
  ["dont on vide le résumé", { excerpt: "  " }, { excerpt: ["blank"] }],
  [
    "dont une image du texte perd son texte de remplacement",
    { images: [image(1, "Une salle"), image(2, null)], imageAlts: { img00000000001: "Une salle", img00000000002: " " } },
    { "image_alts.img00000000002": [{ code: "image_alt_blank", number: 2 }] },
  ],
])("ADR-0074 §4.2 : un article publié %s : invalid, rien n'est écrit", async (_case, fields, errors) => {
  expect(refusal(await update("art00000000002", fields))).toEqual({ code: "invalid", errors })
  expect(s.articles.updates).toEqual([])
  expect(s.auditLog.entries).toEqual([])
})

test("un article publié complet s'enregistre ; le journal dit son état", async () => {
  expect(codeOf(await update("art00000000002"))).toBe("ok")
  expect(s.auditLog.entries.map(({ metadata }) => metadata)).toEqual([{ public_id: "art00000000002", status: "published" }])
})

test("un article archivé s'enregistre sans la règle de publication", async () => {
  expect(codeOf(await update("art00000000003", { excerpt: null }))).toBe("ok")
})

test("hors de l'équipe admin ou content : forbidden ; un article inconnu : not_found ; rien n'est écrit", async () => {
  expect(codeOf(await update("art00000000001", {}, actor("team", 3, { teamRole: "field" })))).toBe("forbidden")
  expect(codeOf(await update("inconnu", {}, null))).toBe("forbidden")
  expect(codeOf(await update("inconnu"))).toBe("not_found")
  expect(s.articles.updates).toEqual([])
  expect(s.auditLog.entries).toEqual([])
})

test("une saisie invalide, ou une couverture refusée par l'adaptateur : invalid, rien au journal", async () => {
  expect(refusal(await update("art00000000001", { title: "" })).errors).toEqual({ title: ["blank"] })
  expect(refusal(await update("art00000000001", { coverPublicId: "inconnue" })).errors).toEqual({ cover_public_id: ["invalid"] })
  expect(s.auditLog.entries).toEqual([])
})
