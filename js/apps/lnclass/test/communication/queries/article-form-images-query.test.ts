import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ArticleFormImagesQuery } from "#server/infrastructure/communication/queries/article-form-images-query.ts"
import { attachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { bodyWith, createArticle, createArticleImage, type ImageRow, sgidOf, testStorage } from "../repositories/support.ts"
import { database, pick, queriesOf } from "./support.ts"

database()
testStorage()
const query = new ArticleFormImagesQuery()
const pictures = async () =>
  [await createArticleImage({ alt: "Une salle de classe" }), await createArticleImage({ fixture: "photo.png" })] as const

/** Ce que Trix envoie : une figure dont data-trix-attachment porte le sgid posé par l'éditeur à l'envoi. */
const trixFigure = (image: ImageRow): string => {
  const attachment = JSON.stringify({ sgid: sgidOf(image), contentType: image.content_type, url: `/blog/images/${image.public_id}` })
  return `<figure data-trix-attachment="${attachment.replaceAll('"', "&quot;")}" data-trix-content-type="${image.content_type}"><img src="x"></figure>`
}

test(
  "les images du texte, dans son ordre, avec sgid, adresse et texte de remplacement enregistré",
  inRollback(async () => {
    const [first, second] = await pictures()
    expect(await query.call({ body: bodyWith([second, first]), imageAlts: {} })).toEqual([
      { publicId: second.public_id, sgid: sgidOf(second), url: `/blog/images/${second.public_id}`, alt: null },
      { publicId: first.public_id, sgid: sgidOf(first), url: `/blog/images/${first.public_id}`, alt: "Une salle de classe" },
    ])
  }),
)

test(
  "le texte de remplacement saisi l'emporte ; vidé, il reste vide ; absent de la saisie, l'enregistré reste",
  inRollback(async () => {
    const [first, second] = await pictures()
    const body = bodyWith([first, second])
    const typed = await query.call({ body, imageAlts: { [first.public_id]: null, [second.public_id]: "Un tableau" } })
    expect(pick(typed, "alt")).toEqual([null, "Un tableau"])
    expect(pick(await query.call({ body }), "alt")).toEqual(["Une salle de classe", null])
  }),
)

test(
  "le texte de Trix se lit comme l'enregistré ; une image citée deux fois compte une fois ; un sgid illisible ou d'un autre modèle est ignoré",
  inRollback(async () => {
    const [first, second] = await pictures()
    const trix = await query.call({ body: `<div>Avant</div>${trixFigure(first)}<div>Après</div>${trixFigure(second)}` })
    expect(pick(trix, "publicId")).toEqual([first.public_id, second.public_id])

    const foreign = attachableSgid({ model: "Orm::User", id: (await create("users")).id })
    const strangers = ["faux", foreign].map((sgid) => `<action-text-attachment sgid="${sgid}"></action-text-attachment>`).join("")
    expect(pick(await query.call({ body: bodyWith([first, first]) + strangers }), "publicId")).toEqual([first.public_id])
  }),
)

test(
  "seules les images de l'article, ou à personne encore, sont montrées, la couverture comprise",
  inRollback(async () => {
    const [free] = await pictures()
    const [own, other] = [await createArticle({ status: "draft" }), await createArticle({ status: "draft" })]
    const [mine, theirs] = [await createArticleImage({ article_id: own.id }), await createArticleImage({ article_id: other.id })]
    const body = bodyWith([mine, theirs, free])

    expect(pick(await query.call({ body, articlePublicId: own.public_id }), "publicId")).toEqual([mine.public_id, free.public_id])
    expect(pick(await query.call({ body }), "publicId")).toEqual([free.public_id])
    expect(await query.coverUrl({ publicId: free.public_id })).toBe(`/blog/images/${free.public_id}`)
    expect(await query.coverUrl({ publicId: mine.public_id, articlePublicId: own.public_id })).toBe(`/blog/images/${mine.public_id}`)
    expect(await query.coverUrl({ publicId: mine.public_id })).toBeNull()
    expect(await query.coverUrl({ publicId: "inconnue" })).toBeNull()
    expect(await query.coverUrl({ publicId: null })).toBeNull()
  }),
)

test(
  "un texte vide ou sans image : aucune image, sans requête",
  inRollback(async () => {
    const { result, statements } = await queriesOf(async () => [
      await query.call({ body: null }),
      await query.call({ body: "<div>Texte seul</div>", imageAlts: {} }),
    ])
    expect(result).toEqual([[], []])
    expect(statements).toEqual([])
  }),
)
