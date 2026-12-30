import { beforeEach, expect, test } from "vitest"
import { ReadArticlePolicy } from "../../../src/communication/policies/read-article-policy.ts"
import type { ArticleRepositoryPort } from "../../../src/communication/ports/article-repository-port.ts"
import { RecordArticleRead } from "../../../src/communication/use-cases/record-article-read.ts"
import { actor, codeOf, contentTeam, FakeReporter, partial, unwrap } from "../fakes.ts"

const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36"
const PUBLISHED = { id: 42, status: "published" } as const
const DRAFT = { id: 1, status: "draft" } as const
const ARCHIVED = { id: 2, status: "archived" } as const
/** La panne du stockage que la livraison déclare rattrapable. */
class Unavailable extends Error {}

let counted: number[]
let reporter: FakeReporter
beforeEach(() => {
  counted = []
  reporter = new FakeReporter()
})

type Input = Parameters<RecordArticleRead["call"]>[0]
const count: ArticleRepositoryPort["incrementReads"] = async ({ articleId }) => {
  counted.push(articleId)
  return true
}
const record = (input: Partial<Input> = {}, incrementReads = count) =>
  new RecordArticleRead({
    articles: partial<ArticleRepositoryPort>({ incrementReads }),
    policy: new ReadArticlePolicy(),
    reporter,
    recoverable: (error) => error instanceof Unavailable,
  }).call({ actor: null, article: PUBLISHED, userAgent: PHONE, headers: new Headers(), ...input })

test("la lecture d'un article publié par un visiteur est comptée, une fois", async () => {
  expect(unwrap(await record())).toBe(true)
  expect(counted).toEqual([42])
})

test("un élève, un enseignant ou une direction connectés comptent comme un visiteur", async () => {
  for (const by of [actor("student"), actor("teacher", 2), actor("school_admin", 3, { schoolId: 9 })])
    expect(unwrap(await record({ actor: by })), by.role).toBe(true)
  expect(counted).toEqual([42, 42, 42])
})

test.each<[string, Partial<Input>]>([
  ...["admin", "content", "field"].map((teamRole): [string, Partial<Input>] => [
    `l'équipe (${teamRole})`,
    { actor: actor("team", 7, { teamRole }) },
  ]),
  ...["WhatsApp/2.23.20.0", "facebookexternalhit/1.1", "Googlebot/2.1", "curl/8.5.0", "", null].map(
    (userAgent): [string, Partial<Input>] => [`l'agent ${JSON.stringify(userAgent)}`, { userAgent }],
  ),
  ...["Sec-Purpose", "X-Sec-Purpose", "Purpose"].map((header): [string, Partial<Input>] => [
    `un préchargement annoncé par ${header}`,
    { headers: new Headers({ [header]: "prefetch" }) },
  ]),
  ["l'aperçu d'un brouillon par l'équipe", { article: DRAFT, actor: contentTeam() }],
  ["l'aperçu d'un article archivé par l'équipe", { article: ARCHIVED, actor: contentTeam() }],
])("BL-17 : %s ne compte jamais, sans erreur", async (_case, input) => {
  expect(unwrap(await record(input))).toBe(false)
  expect(counted).toEqual([])
})

test("BL-17 : pour un visiteur, un brouillon est introuvable, un article archivé expiré ; rien n'est compté", async () => {
  expect(codeOf(await record({ article: DRAFT }))).toBe("not_found")
  expect(codeOf(await record({ article: ARCHIVED }))).toBe("expired")
  expect(counted).toEqual([])
})

test("un article qui n'est plus publié quand le compteur passe n'est pas compté", async () => {
  expect(unwrap(await record({}, async () => false))).toBe(false)
})

test("une panne du compteur ne lève jamais : la page est lue, l'erreur signalée comme traitée, avec l'article", async () => {
  const error = new Unavailable("base indisponible")

  expect(unwrap(await record({}, () => Promise.reject(error)))).toBe(false)
  expect(reporter.reports).toEqual([{ error, handled: true, context: { article_id: 42 } }])
})

test("toute autre erreur est un bogue : ni avalée, ni signalée", async () => {
  const error = new TypeError("x is not a function")

  await expect(record({}, () => Promise.reject(error))).rejects.toBe(error)
  expect(reporter.reports).toEqual([])
})
