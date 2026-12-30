import { beforeEach, expect, test } from "vitest"
import { ArticleInput } from "../../../src/communication/dtos/article-input.ts"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import { CreateArticle } from "../../../src/communication/use-cases/create-article.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, contentTeam, FakeArticles, FakeAuditLog, FakeTransaction, NOT_EDITORS, refusal, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 5, 9)

const setup = () => ({ articles: new FakeArticles(), auditLog: new FakeAuditLog(), transaction: new FakeTransaction() })
let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})
const create = (fields: ConstructorParameters<typeof ArticleInput>[0] = {}, by: ReturnType<typeof actor> | null = contentTeam()) =>
  new CreateArticle({ ...s, articles: s.articles.port, policy: new ManageArticlesPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    dto: new ArticleInput({ title: "Réviser le BEPC en 4 semaines", body: "<div>Un plan.</div>", ...fields }),
  })

test("BL-07 : un membre content crée un brouillon dont il est l'auteur ; article.created au journal, dans une transaction", async () => {
  expect(unwrap(await create())).toMatchObject({ publicId: "art00000000004", status: "draft" })
  expect(s.articles.created).toMatchObject([{ dto: { title: "Réviser le BEPC en 4 semaines" }, authorId: 7, at: NOW }])
  expect(s.auditLog.entries).toEqual([
    {
      action: "article.created",
      actorId: 7,
      subjectType: "Article",
      subjectId: 4,
      metadata: { public_id: "art00000000004" },
      at: NOW,
    },
  ])
  expect(s.transaction.calls).toBe(1)
})

test("BL-07 : un membre admin crée aussi un brouillon", async () => {
  expect(codeOf(await create({}, actor("team", 2, { teamRole: "admin" })))).toBe("ok")
  expect(s.articles.created.map(({ authorId }) => authorId)).toEqual([2])
})

test("BL-08 : terrain, enseignant, direction, élève, visiteur : forbidden, rien n'est écrit, avant même la saisie", async () => {
  for (const by of NOT_EDITORS) expect(codeOf(await create({ title: "" }, by)), by?.role).toBe("forbidden")
  expect(s.articles.created).toEqual([])
  expect(s.auditLog.entries).toEqual([])
})

test.each([
  ["une saisie invalide : les erreurs du formulaire", { title: " ", signature: "moi" }, { title: ["blank"], signature: ["inclusion"] }],
  ["une couverture refusée par l'adaptateur", { coverPublicId: "inconnue" }, { cover_public_id: ["invalid"] }],
])("%s ; rien n'est écrit", async (_case, fields, errors) => {
  expect(refusal(await create(fields))).toEqual({ code: "invalid", errors })
  expect(s.articles.created).toEqual([])
  expect(s.auditLog.entries).toEqual([])
})
