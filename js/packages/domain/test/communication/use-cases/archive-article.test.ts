import { beforeEach, expect, test } from "vitest"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import { ArchiveArticle } from "../../../src/communication/use-cases/archive-article.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, contentTeam, FakeArticles, FakeAuditLog, FakeTransaction, MINUTE, refusal, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 8, 16)
const CONFLICT = { code: "conflict", errors: { base: ["transition_not_allowed"] } }

const setup = () => ({
  articles: new FakeArticles(
    ...(["draft", "published", "archived"] as const).map((status, index) => ({
      id: index + 1,
      publicId: `art0000000000${index + 1}`,
      title: status,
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
const archive = (publicId: string, { by = contentTeam(), now = NOW }: { by?: ReturnType<typeof actor> | null; now?: Date } = {}) =>
  new ArchiveArticle({ ...s, articles: s.articles.port, policy: new ManageArticlesPolicy(), clock: fixedClock(now) }).call({
    actor: by,
    publicId,
  })

test("BL-07 : un article publié est archivé et relu ; article.archived au journal, dans une transaction", async () => {
  expect(unwrap(await archive("art00000000002"))).toMatchObject({ status: "archived", archivedAt: NOW })
  expect(s.articles.transitions).toEqual([[2, "archived", NOW]])
  expect(s.auditLog.entries).toEqual([
    {
      action: "article.archived",
      actorId: 7,
      subjectType: "Article",
      subjectId: 2,
      metadata: { public_id: "art00000000002", from: "published" },
      at: NOW,
    },
  ])
  expect(s.transaction.calls).toBe(1)
})

test.each([
  ["un brouillon", "art00000000001"],
  ["un article déjà archivé", "art00000000003"],
])("%s : conflict avant toute transaction, rien n'est écrit", async (_case, publicId) => {
  expect(refusal(await archive(publicId))).toEqual(CONFLICT)
  expect(s.articles.transitions).toEqual([])
  expect(s.auditLog.entries).toEqual([])
  expect(s.transaction.calls).toBe(0)
})

test("deux archivages simultanés : le second, qui a lu l'article publié, reçoit conflict ; date et journal gardent le premier", async () => {
  s.articles.readBeforeWrites()

  expect(codeOf(await archive("art00000000002"))).toBe("ok")
  expect(refusal(await archive("art00000000002", { now: new Date(NOW.getTime() + MINUTE) }))).toEqual(CONFLICT)
  expect(s.articles.live(2).archivedAt).toEqual(NOW)
  expect(s.auditLog.entries.map(({ action }) => action)).toEqual(["article.archived"])
})

test("BL-08 : hors de l'équipe admin ou content : forbidden ; un article inconnu : not_found", async () => {
  expect(codeOf(await archive("art00000000002", { by: actor("team", 3, { teamRole: "field" }) }))).toBe("forbidden")
  expect(codeOf(await archive("inconnu", { by: null }))).toBe("forbidden")
  expect(codeOf(await archive("inconnu"))).toBe("not_found")
  expect(s.articles.transitions).toEqual([])
})
