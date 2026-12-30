import { CONTENT_STATUSES, type ContentStatus } from "../../shared/content-status.ts"
import { type ErrorRecord, Errors } from "../../shared/errors.ts"
import { charLength, isBlank, strip } from "../../shared/natural-key.ts"
import { withoutTags } from "../../shared/plain-text.ts"
import { ArticleImage } from "./article-image.ts"

export type ArticleFields = {
  readonly id?: number | null
  readonly publicId?: string | null
  readonly slug?: string | null
  readonly title?: string | null
  readonly excerpt?: string | null
  readonly body?: string | null
  readonly signature?: string | null
  readonly status: ContentStatus
  readonly authorId?: number | null
  readonly cover?: ArticleImage | null
  readonly coverAlt?: string | null
  readonly images?: readonly ArticleImage[]
  readonly publishedAt?: Date | null
  readonly archivedAt?: Date | null
  readonly readsCount?: number | null
  readonly createdAt?: Date | null
  readonly updatedAt?: Date | null
}

/** Un article du blog : plafonds, signature, cycle des contenus, et règle de complétude de sa publication. */
export class Article {
  /** Ses messages sont ceux de la saisie : une seule source. */
  static readonly modelKey = "dtos/communication/article_input"
  static readonly TITLE_MAX = 120
  static readonly EXCERPT_MAX = 200
  /** Caractères de HTML. */
  static readonly BODY_MAX = 100_000
  static readonly SIGNATURES: readonly string[] = ["team", "author"]
  static readonly SPACES = /&nbsp;|\u00a0/g

  errors = new Errors()
  readonly id: number | null
  readonly publicId: string | null
  readonly slug: string | null
  readonly title: string | null
  readonly excerpt: string | null
  readonly body: string | null
  readonly signature: string | null
  readonly status: ContentStatus
  readonly authorId: number | null
  readonly cover: ArticleImage | null
  readonly coverAlt: string | null
  /** Les images du texte, dans l'ordre du texte, chacune avec son alt. */
  readonly images: readonly ArticleImage[]
  readonly publishedAt: Date | null
  readonly archivedAt: Date | null
  readonly readsCount: number | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null

  constructor(fields: ArticleFields) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.slug = fields.slug ?? null
    this.title = fields.title ?? null
    this.excerpt = fields.excerpt ?? null
    this.body = fields.body ?? null
    this.signature = fields.signature ?? null
    this.status = fields.status
    this.authorId = fields.authorId ?? null
    this.cover = fields.cover ?? null
    this.coverAlt = fields.coverAlt ?? null
    this.images = fields.images ?? []
    this.publishedAt = fields.publishedAt ?? null
    this.archivedAt = fields.archivedAt ?? null
    this.readsCount = fields.readsCount ?? null
    this.createdAt = fields.createdAt ?? null
    this.updatedAt = fields.updatedAt ?? null
  }

  get isDraft(): boolean {
    return this.status === "draft"
  }
  get isPublished(): boolean {
    return this.status === "published"
  }
  get isArchived(): boolean {
    return this.status === "archived"
  }

  get isValid(): boolean {
    return this.#validate().empty
  }

  #validate(): Errors {
    this.errors = new Errors()
    if (isBlank(this.title)) this.errors.add("title", "blank")
    this.#limit("title", this.title, Article.TITLE_MAX)
    this.#limit("excerpt", this.excerpt, Article.EXCERPT_MAX)
    this.#limit("body", this.body, Article.BODY_MAX)
    if (!Article.SIGNATURES.some((signature) => signature === this.signature)) this.errors.add("signature", "inclusion")
    if (!CONTENT_STATUSES.some((status) => status === this.status)) this.errors.add("status", "inclusion")
    return this.errors
  }

  /**
   * Lue par la publication et par l'enregistrement d'un article publié : {} s'il est publiable tel quel, sinon les champs
   * dans l'ordre du formulaire, « image_alts.<public_id> » compris (numérotée dans l'ordre du texte).
   */
  get publicationErrors(): ErrorRecord {
    const errors = this.#validate()
    if (strip(this.excerpt ?? "") === "") errors.add("excerpt", "blank")
    if (this.cover && strip(this.coverAlt ?? "") === "") errors.add("cover_alt", "blank")
    const text = withoutTags(this.body ?? "", " ").replace(Article.SPACES, " ")
    if (strip(text) === "") errors.add("body", "blank")
    if (this.images.length > ArticleImage.MAX_PER_ARTICLE)
      errors.add("body", { code: "too_many_images", count: ArticleImage.MAX_PER_ARTICLE })
    this.images.forEach((image, index) => {
      if (!image.hasAlt) errors.add(`image_alts.${image.publicId}`, { code: "image_alt_blank", number: index + 1 })
    })
    return errors.toRecord()
  }

  #limit(attribute: string, value: string | null, count: number): void {
    if (charLength(value) > count) this.errors.add(attribute, { code: "too_long", count })
  }
}
