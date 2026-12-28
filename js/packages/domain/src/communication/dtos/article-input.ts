import type { ContentStatus } from "../../shared/content-status.ts"
import { Errors } from "../../shared/errors.ts"
import { charLength, squish, strip } from "../../shared/natural-key.ts"
import { Article } from "../entities/article.ts"
import { ArticleImage } from "../entities/article-image.ts"

/**
 * Une image du texte telle que la modale la montre, reconstruite par l'appelant depuis le texte envoyé et imageAlts : un re-rendu
 * 422 garde les images et leurs textes.
 */
export type FormImage = { readonly publicId: string; readonly sgid: string; readonly url: string; readonly alt: string | null }

type Fields = {
  title?: string | null
  excerpt?: string | null
  /** Le HTML de l'éditeur, assaini par l'adaptateur à l'écriture. */
  body?: string | null
  signature?: string | null
  coverPublicId?: string | null
  coverUrl?: string | null
  coverAlt?: string | null
  /** publicId → texte de remplacement (champs article[image_alts][<public_id>]). */
  imageAlts?: Readonly<Record<string, string | null>>
  /** Dans l'ordre du texte. */
  images?: readonly FormImage[]
}

const squished = (text: string | null | undefined): string | null => squish(text ?? "") || null

/** La saisie d'un article dans la modale de l'équipe : titre, résumé, texte, signature, couverture, textes de remplacement. */
export class ArticleInput {
  static readonly modelKey = "dtos/communication/article_input"

  errors = new Errors()
  readonly title: string
  readonly excerpt: string | null
  readonly body: string
  readonly signature: string
  readonly coverPublicId: string | null
  readonly coverUrl: string | null
  readonly coverAlt: string | null
  readonly imageAlts: ReadonlyMap<string, string | null>
  images: readonly FormImage[]

  constructor(fields: Fields = {}) {
    this.title = squish(fields.title ?? "")
    this.excerpt = squished(fields.excerpt)
    this.body = fields.body ?? ""
    this.signature = fields.signature === undefined ? "team" : strip(fields.signature ?? "")
    this.coverPublicId = strip(fields.coverPublicId ?? "") || null
    this.coverUrl = fields.coverUrl ?? null
    this.coverAlt = squished(fields.coverAlt)
    this.imageAlts = new Map(Object.entries(fields.imageAlts ?? {}).map(([publicId, alt]) => [publicId, squished(alt)]))
    this.images = fields.images ?? []
  }

  get isValid(): boolean {
    this.errors = new Errors()
    if (this.title === "") this.errors.add("title", "blank")
    this.#limit("title", this.title, Article.TITLE_MAX)
    this.#limit("excerpt", this.excerpt, Article.EXCERPT_MAX)
    this.#limit("body", this.body, Article.BODY_MAX)
    if (!Article.SIGNATURES.includes(this.signature)) this.errors.add("signature", "inclusion")
    this.#limit("cover_alt", this.coverAlt, ArticleImage.ALT_MAX)
    for (const [publicId, alt] of this.imageAlts) this.#limit(`image_alts.${publicId}`, alt, ArticleImage.ALT_MAX)
    return this.errors.empty
  }

  /**
   * L'article tel qu'il serait enregistré, pour la règle de complétude de la publication : la couverture désignée, et les images
   * du texte avec le texte de remplacement saisi pour chacune.
   */
  toArticle({ status }: { status: ContentStatus }): Article {
    return new Article({
      title: this.title,
      excerpt: this.excerpt,
      body: this.body,
      signature: this.signature,
      status,
      coverAlt: this.coverAlt,
      cover: this.coverPublicId === null ? null : new ArticleImage({ publicId: this.coverPublicId }),
      images: this.images.map(({ publicId }) => new ArticleImage({ publicId, alt: this.imageAlts.get(publicId) ?? null })),
    })
  }

  #limit(attribute: string, value: string | null, count: number): void {
    if (charLength(value) > count) this.errors.add(attribute, { code: "too_long", count })
  }
}
