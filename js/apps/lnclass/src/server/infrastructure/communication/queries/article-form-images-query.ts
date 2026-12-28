import { db } from "@lnclass/db"
import type { FormImage } from "@lnclass/domain/communication/dtos/article-input"
import { attachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { attachmentsOf, canonicalHtml } from "../repositories/article-html.ts"
import { ARTICLE_IMAGE } from "../repositories/article-image-store.ts"

const url = (publicId: string): string => `/blog/images/${publicId}`

/** Les images de l'article, ou à personne encore : l'assainisseur retirerait les autres. */
const admissible = (articlePublicId: string | null) =>
  db()
    .selectFrom("article_images")
    .leftJoin("articles", "articles.id", "article_images.article_id")
    .where((eb) =>
      eb.or([
        eb("article_images.article_id", "is", null),
        ...(articlePublicId === null ? [] : [eb("articles.public_id", "=", articlePublicId)]),
      ]),
    )

/** Le texte est d'abord canonisé (figures de Trix → pièces jointes) ; les sgid se lisent sans requête. */
const citedIds = (body: string | null): number[] => [
  ...new Set(attachmentsOf(canonicalHtml(body ?? "")).flatMap(({ gid }) => (gid?.model === ARTICLE_IMAGE ? [gid.id] : []))),
]

/** Images du texte d'un article pour la modale, et l'adresse de sa couverture. */
export class ArticleFormImagesQuery {
  /**
   * body : le HTML enregistré, ou celui que Trix envoie (figures) ; imageAlts : la saisie, { publicId => alt }. Dans l'ordre du
   * texte ; un texte de remplacement absent de la saisie garde sa valeur enregistrée.
   */
  async call(input: {
    body: string | null
    imageAlts?: Readonly<Record<string, string | null>>
    articlePublicId?: string | null
  }): Promise<FormImage[]> {
    const { body, imageAlts = {}, articlePublicId = null } = input
    const ids = citedIds(body)
    if (ids.length === 0) return []

    const found = await admissible(articlePublicId)
      .where("article_images.id", "in", ids)
      .select(["article_images.id", "article_images.public_id as publicId", "article_images.alt"])
      .execute()
    const images = new Map(found.map((image) => [image.id, image]))
    return ids.flatMap((id) => {
      const image = images.get(id)
      if (!image) return []
      const { publicId } = image
      const alt = Object.hasOwn(imageAlts, publicId) ? (imageAlts[publicId] ?? null) : image.alt
      return [{ publicId, sgid: attachableSgid({ model: ARTICLE_IMAGE, id }), url: url(publicId), alt }]
    })
  }

  /** L'adresse de la couverture désignée, si elle est à l'article ou à personne encore. */
  async coverUrl({
    publicId,
    articlePublicId = null,
  }: {
    publicId: string | null
    articlePublicId?: string | null
  }): Promise<string | null> {
    if (publicId === null) return null
    const found = await admissible(articlePublicId)
      .where("article_images.public_id", "=", publicId)
      .select("article_images.id")
      .executeTakeFirst()
    return found ? url(publicId) : null
  }
}
