import { db, transaction } from "@lnclass/db"
import { inRollback, create as insert } from "@lnclass/db/testing"
import { ArticleInput } from "@lnclass/domain/communication/dtos/article-input"
import type { Article } from "@lnclass/domain/communication/entities/article"
import { afterEach, expect, test, vi } from "vitest"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import { attachableSgid, parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import {
  bodyWith,
  createArticle,
  createArticleImage,
  DAY,
  HOUR,
  hold,
  type ImageRow,
  isStored,
  pick,
  race,
  rows,
  sgidOf,
  shift,
  teamMember,
  testDatabase,
  testStorage,
  untilBlocked,
} from "./support.ts"

const forced = vi.hoisted((): { publicId: string | null } => ({ publicId: null }))
vi.mock("@lnclass/domain/shared/public-id", async (original) => {
  const { newPublicId, ...others } = await original<typeof import("@lnclass/domain/shared/public-id")>()
  return { ...others, newPublicId: () => forced.publicId ?? newPublicId() }
})
afterEach(() => {
  forced.publicId = null
})

testDatabase()
testStorage()

const repository = new ArticleRepository()
const AT = new Date("2026-10-05T09:30:00Z")
const SLUG = "reviser-le-bepc-en-4-semaines"
type Input = NonNullable<ConstructorParameters<typeof ArticleInput>[0]>

const input = (fields: Input = {}) =>
  new ArticleInput({
    title: "Réviser le BEPC en 4 semaines",
    excerpt: "Un plan semaine par semaine.",
    body: "<div>Commencez par les maths.</div>",
    signature: "team",
    ...fields,
  })
const saveNew = async (fields: Input = {}, authorId?: number) =>
  repository.create({ dto: input(fields), authorId: authorId ?? (await teamMember()).id, at: AT })
const articleOf = (result: Awaited<ReturnType<typeof saveNew>>): Article & { id: number; publicId: string } => {
  if (!result.ok) throw new Error(JSON.stringify(result))
  const { value } = result
  if (value.id === null || value.publicId === null) throw new Error("article sans identifiant")
  return value as Article & { id: number; publicId: string }
}
const created = async (fields: Input = {}) => articleOf(await saveNew(fields))
const updated = async (id: number, fields: Input, at = AT) => articleOf(await repository.update({ id, dto: input(fields), at }))
const find = async (publicId: string): Promise<Article> => {
  const article = await repository.findByPublicId({ publicId })
  if (!article) throw new Error("article introuvable")
  return article
}
const images = async (): Promise<Map<number, ImageRow>> => new Map((await rows("article_images")).map((image) => [image.id, image]))
const holders = async (...wanted: ImageRow[]) => {
  const known = await images()
  return wanted.map(({ id }) => known.get(id)?.article_id)
}
const citedBy = (html: string | null): (number | undefined)[] =>
  [...(html ?? "").matchAll(/sgid="([^"]*)"/g)].map(([, sgid]) => parseAttachableSgid(sgid)?.id)
const attachment = (sgid: string) => `<action-text-attachment sgid="${sgid}" content-type="image/jpeg"></action-text-attachment>`
const failed = (code: string, errors: Record<string, string[]>) => ({ ok: false, code, errors })
const articlesCount = async () => (await rows("articles")).length

test(
  "BL-10 : le slug naît du titre, un titre identique donne -2 puis -3, il ne bouge plus",
  inRollback(async () => {
    const author = await teamMember()
    const first = articleOf(await saveNew({}, author.id))
    expect([first.slug, (await created()).slug, (await created()).slug]).toEqual([SLUG, `${SLUG}-2`, `${SLUG}-3`])
    expect(first).toMatchObject({
      status: "draft",
      signature: "team",
      authorId: author.id,
      readsCount: 0,
      createdAt: AT,
      updatedAt: AT,
      publishedAt: null,
      excerpt: "Un plan semaine par semaine.",
      body: "<div>Commencez par les maths.</div>",
    })
    expect(first.publicId).toHaveLength(14)

    const next = shift(AT, DAY)
    expect(await updated(first.id, { title: "Réviser le BAC" }, next)).toMatchObject({
      title: "Réviser le BAC",
      slug: SLUG,
      status: "draft",
      createdAt: AT,
      updatedAt: next,
    })
    expect([(await created({ title: "???" })).slug, (await created({ title: "π" })).slug]).toEqual(["article", "article-2"])
    await expect(repository.update({ id: 0, dto: input(), at: AT })).rejects.toThrow()
  }),
)

test(
  "la violation d'un autre index unique (public_id) n'est pas une collision de slug : elle remonte",
  inRollback(async () => {
    forced.publicId = (await created()).publicId
    await expect(saveNew()).rejects.toMatchObject({ constraint: "index_articles_on_public_id" })
    expect(await articlesCount()).toBe(1)
  }),
)

test(
  "BL-16 : le texte est assaini à l'écriture ; un h1 devient un h2 ; une image d'un autre article part",
  inRollback(async () => {
    const foreign = await createArticleImage({ article_id: (await createArticle()).id })
    const user = attachment(attachableSgid({ model: "Orm::User", id: 1 }))
    const article = await created({
      body: `<h1>Semaine 1</h1><div onclick="x()">Texte<script>alert(1)</script></div><a href="javascript:x()">lien</a>${user}${bodyWith([foreign], "fin")}`,
    })
    expect(article.body).toBe("<h2>Semaine 1</h2><div>Texte</div><a>lien</a><div>fin</div>")
    expect(article.images).toEqual([])
  }),
)

test(
  "un sgid illisible, ou l'image d'une question : invalid sur le texte, aucune image détruite ni rattachée",
  inRollback(async () => {
    const first = await createArticleImage()
    const second = await createArticleImage()
    const article = await created({ body: bodyWith([first, second]) })
    const refused = failed("invalid", { body: ["image_unreadable"] })

    for (const sgid of [`${sgidOf(second)}x`, attachableSgid({ model: "Orm::QuestionImage", id: 1 })])
      expect(
        await repository.update({ id: article.id, dto: input({ body: bodyWith([first]) + attachment(sgid) }), at: shift(AT, DAY) }),
      ).toEqual(refused)
    expect(await saveNew({ body: attachment("faux") })).toEqual(refused)

    expect(await holders(first, second)).toEqual([article.id, article.id])
    expect(citedBy((await find(article.publicId)).body)).toEqual([first.id, second.id])
    expect(await articlesCount()).toBe(1)
  }),
)

test(
  "créer rattache la couverture et les images citées, avec leurs textes de remplacement, dans l'ordre du texte",
  inRollback(async () => {
    const cover = await createArticleImage()
    const first = await createArticleImage()
    const second = await createArticleImage({ fixture: "photo.png" })
    // Trix envoie des figures : elles deviennent des pièces jointes avant l'assainissement.
    const json = JSON.stringify({
      sgid: sgidOf(second),
      contentType: "image/png",
      url: "https://ailleurs.test/x.png",
      width: 64,
      height: 48,
    })
    const figure = `<figure data-trix-attachment="${json.replaceAll('"', "&quot;")}" data-trix-attributes="{&quot;caption&quot;:&quot;Carte&quot;}"><img src="x"></figure>`

    const article = await created({
      body: bodyWith([first], "Avant") + figure,
      coverPublicId: cover.public_id,
      coverAlt: "Des élèves",
      imageAlts: { [first.public_id]: "Un cahier", [cover.public_id]: "ignoré" },
    })

    expect(article.images.map(({ publicId, alt }) => [publicId, alt])).toEqual([
      [first.public_id, "Un cahier"],
      [second.public_id, null],
    ])
    expect(article.cover).toEqual({
      publicId: cover.public_id,
      id: cover.id,
      articleId: article.id,
      alt: null,
      contentType: "image/jpeg",
      byteSize: cover.byte_size,
      width: 64,
      height: 48,
    })
    expect(article.coverAlt).toBe("Des élèves")
    expect(await holders(cover, first, second)).toEqual([article.id, article.id, article.id])
    expect(article.body).toBe(
      `${bodyWith([first], "Avant")}<action-text-attachment sgid="${sgidOf(second)}" content-type="image/png" width="64" height="48" caption="Carte"></action-text-attachment>`,
    )
    expect(await find(article.publicId)).toEqual(article)
  }),
)

test(
  "une figure de Trix sans contenu lisible disparaît ; une pièce jointe sans sgid part, l'article s'enregistre",
  inRollback(async () => {
    const image = await createArticleImage()
    const body =
      `<figure data-trix-attachment="{illisible">légende</figure><figure data-trix-attachment="{}"></figure>` +
      `<figure data-trix-attachment="{&quot;contentType&quot;:&quot;text/html&quot;,&quot;content&quot;:&quot;&lt;hr&gt;&quot;}"></figure>` +
      `<action-text-attachment content-type="text/html" content="&lt;hr&gt;"></action-text-attachment>`
    expect((await created({ body: body + bodyWith([image]) })).body).toBe(bodyWith([image]))
  }),
)

test(
  "une couverture inconnue ou d'un autre article est refusée ; rien n'est écrit",
  inRollback(async () => {
    const foreign = await createArticleImage({ article_id: (await createArticle()).id })
    for (const coverPublicId of ["inconnu0000000", foreign.public_id])
      expect(await saveNew({ coverPublicId }), coverPublicId).toEqual(failed("invalid", { cover_public_id: ["invalid"] }))
    expect(await articlesCount()).toBe(1)
  }),
)

test(
  "modifier supprime une image retirée du texte et l'ancienne couverture, jamais une image citée ; le fichier part après",
  inRollback(async () => {
    const kept = await createArticleImage()
    const removed = await createArticleImage()
    const oldCover = await createArticleImage()
    const newCover = await createArticleImage()
    const article = await created({ body: bodyWith([kept, removed]), coverPublicId: oldCover.public_id })
    const file = await fileStore.find({ recordType: "Orm::ArticleImage", recordId: removed.id, name: "file" })

    let storedDuring = false
    const result = await transaction(async () => {
      const value = await updated(article.id, {
        body: bodyWith([kept]),
        coverPublicId: newCover.public_id,
        imageAlts: { [kept.public_id]: "Gardée" },
      })
      storedDuring = isStored(file?.key ?? "")
      return value
    })

    expect([...(await images()).keys()].sort()).toEqual([kept.id, newCover.id].sort())
    expect(await holders(kept, newCover)).toEqual([article.id, article.id])
    expect([storedDuring, isStored(file?.key ?? "")]).toEqual([true, false])
    expect(await rows("active_storage_blobs")).toHaveLength(2)
    expect(result.images.map(({ publicId, alt }) => [publicId, alt])).toEqual([[kept.public_id, "Gardée"]])
    expect(result.cover?.publicId).toBe(newCover.public_id)
  }),
)

test(
  "modifier sans couverture la retire ; celle d'un autre article est refusée sans rien changer ; citée, elle reste",
  inRollback(async () => {
    const cover = await createArticleImage()
    const article = await created({ coverPublicId: cover.public_id, coverAlt: "Couverture" })
    const foreign = await createArticleImage({ article_id: (await createArticle()).id })

    const refused = await repository.update({ id: article.id, dto: input({ title: "Autre", coverPublicId: foreign.public_id }), at: AT })
    expect(refused).toEqual(failed("invalid", { cover_public_id: ["invalid"] }))
    expect(await find(article.publicId)).toMatchObject({ title: "Réviser le BEPC en 4 semaines", cover: { id: cover.id } })

    expect((await updated(article.id, { coverAlt: "Couverture", body: bodyWith([cover]) })).cover).toBeNull()
    expect(await holders(cover)).toEqual([article.id])
    expect((await updated(article.id, {})).images).toEqual([])
    expect((await images()).has(cover.id)).toBe(false)
  }),
)

test(
  "une image envoyée pour l'article mais pas encore citée reste rattachable ; une orpheline aussi",
  inRollback(async () => {
    const article = await created()
    const own = await createArticleImage({ article_id: article.id })
    const orphan = await createArticleImage()
    const saved = await updated(article.id, { body: bodyWith([own, orphan]) })
    expect(saved.images.map(({ publicId }) => publicId)).toEqual([own.public_id, orphan.public_id])
  }),
)

test(
  "un texte de remplacement absent de la saisie est gardé, vidé il s'efface ; une image citée deux fois compte une fois",
  inRollback(async () => {
    const first = await createArticleImage()
    const second = await createArticleImage()
    const article = await created({
      body: bodyWith([first, second, first]),
      imageAlts: { [first.public_id]: "Un cahier", [second.public_id]: "Un tableau" },
    })
    expect(article.images.map(({ publicId }) => publicId)).toEqual([first.public_id, second.public_id])

    const saved = await updated(article.id, { body: bodyWith([first, second]), imageAlts: { [second.public_id]: " " } })
    expect(saved.images.map(({ alt }) => alt)).toEqual(["Un cahier", null])
  }),
)

test(
  "les images d'un article sont les siennes, même si son texte en cite une autre",
  inRollback(async () => {
    const foreign = await createArticleImage({ article_id: (await createArticle()).id })
    const article = await createArticle()
    const own = await createArticleImage({ article_id: article.id })
    await db()
      .updateTable("action_text_rich_texts")
      .set({ body: bodyWith([foreign, own]) })
      .where("record_id", "=", article.id)
      .execute()
    expect((await find(article.public_id)).images.map(({ publicId }) => publicId)).toEqual([own.public_id])
  }),
)

test(
  "findByPublicId lit tout état ; null pour un article inconnu",
  inRollback(async () => {
    const archived = await createArticle({ status: "archived", archived_at: AT, signature: "author", title: "Ancien" })
    const found = await find(archived.public_id)
    expect(found).toMatchObject({
      id: archived.id,
      status: "archived",
      signature: "author",
      title: "Ancien",
      slug: archived.slug,
      archivedAt: AT,
      cover: null,
      images: [],
      isArchived: true,
    })
    expect(await repository.findByPublicId({ publicId: "inconnu0000000" })).toBeNull()
  }),
)

test(
  "BL-11 : publier pose la date la première fois ; archiver puis remettre en ligne la garde ; un geste déjà fait rend false",
  inRollback(async () => {
    const { id, publicId } = await created()
    const [dayAfter, later] = [shift(AT, DAY), shift(AT, 2 * DAY)]

    expect(await repository.transition({ id, to: "archived", at: AT })).toBe(false)
    expect(await repository.transition({ id, to: "published", at: AT })).toBe(true)
    expect(await repository.transition({ id, to: "published", at: shift(AT, HOUR) })).toBe(false)
    expect(await find(publicId)).toMatchObject({ status: "published", publishedAt: AT, archivedAt: null, updatedAt: AT })

    expect(await repository.transition({ id, to: "archived", at: dayAfter })).toBe(true)
    expect(await repository.transition({ id, to: "archived", at: later })).toBe(false)
    expect(await find(publicId)).toMatchObject({ status: "archived", publishedAt: AT, archivedAt: dayAfter, updatedAt: dayAfter })

    expect(await repository.transition({ id, to: "published", at: later })).toBe(true)
    expect(await find(publicId)).toMatchObject({ status: "published", publishedAt: AT, archivedAt: null, updatedAt: later })
    await expect(repository.transition({ id, to: "draft" as "archived", at: AT })).rejects.toThrow("draft")
  }),
)

test(
  "BL-17 : une lecture ne change pas updated_at ; un brouillon ou un archivé n'est pas compté",
  inRollback(async () => {
    const published = await createArticle({ updated_at: AT })
    const draft = await createArticle({ status: "draft" })
    const archived = await createArticle({ status: "archived", archived_at: AT })
    const reads = []
    for (const { id } of [published, published, draft, archived]) reads.push(await repository.incrementReads({ articleId: id }))
    expect(reads).toEqual([true, true, false, false])
    expect(await find(published.public_id)).toMatchObject({ readsCount: 2, updatedAt: AT })
    expect((await rows("articles")).map(({ reads_count }) => reads_count).sort()).toEqual([0, 0, 2])
  }),
)

// De vraies transactions concurrentes, validées : après les autres.
test("BL-10 : une collision de slug concurrente recalcule le slug et réessaie une fois ; une seconde rend conflict", async () => {
  const author = (await teamMember()).id
  const title = "Course au slug"
  const [, second] = await race(
    () => saveNew({ title }, author),
    () => saveNew({ title }, author),
  )
  expect(articleOf(second).slug).toBe("course-au-slug-2")

  const third = await hold(() => insert("articles", { author_id: author, slug: "course-au-slug-3" }))
  const fourth = await hold(() => insert("articles", { author_id: author, slug: "course-au-slug-4" }))
  const refused = saveNew({ title }, author)
  await untilBlocked()
  await third.release()
  await untilBlocked()
  await fourth.release()
  expect(await refused).toEqual(failed("conflict", { base: ["write_failed"] }))
  expect(await articlesCount()).toBe(4)
})

test("une image prise par un autre article entre l'assainissement et le rattachement : conflict, rien n'est écrit", async () => {
  const author = (await teamMember()).id
  const image = await createArticleImage()
  const other = await createArticle({ author_id: author })
  const before = await articlesCount()

  // Dans la transaction du use case, comme en production.
  const [, result] = await race(
    () => db().updateTable("article_images").set({ article_id: other.id }).where("id", "=", image.id).execute(),
    () => transaction(() => saveNew({ body: bodyWith([image]), imageAlts: { [image.public_id]: "Carte" } }, author)),
  )

  expect(result).toEqual(failed("conflict", { base: ["write_failed"] }))
  expect((await images()).get(image.id)).toMatchObject({ article_id: other.id, alt: null })
  expect(await articlesCount()).toBe(before)
  expect(pick(await rows("action_text_rich_texts"), "record_id")).toHaveLength(before - 2)
})
