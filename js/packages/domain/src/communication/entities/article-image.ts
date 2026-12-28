import { strip } from "../../shared/natural-key.ts"

/** Une image d'article (couverture ou image du texte) ; l'alt de la couverture est porté par l'article (coverAlt). */
export class ArticleImage {
  /** Ce que lit ImageHeader : ni GIF, ni WebP animé, ni SVG. */
  static readonly CONTENT_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"]
  static readonly MAX_MEGABYTES = 1
  static readonly MAX_BYTES = 1024 * 1024
  static readonly MAX_SIDE = 1600
  /** Images du texte d'un article ; la couverture n'est pas comptée. */
  static readonly MAX_PER_ARTICLE = 10
  static readonly ALT_MAX = 150

  readonly publicId: string
  readonly id: number | null
  readonly articleId: number | null
  readonly alt: string | null
  readonly contentType: string | null
  readonly byteSize: number | null
  readonly width: number | null
  readonly height: number | null

  constructor(fields: {
    publicId: string
    id?: number | null
    articleId?: number | null
    alt?: string | null
    contentType?: string | null
    byteSize?: number | null
    width?: number | null
    height?: number | null
  }) {
    this.publicId = fields.publicId
    this.id = fields.id ?? null
    this.articleId = fields.articleId ?? null
    this.alt = fields.alt ?? null
    this.contentType = fields.contentType ?? null
    this.byteSize = fields.byteSize ?? null
    this.width = fields.width ?? null
    this.height = fields.height ?? null
  }

  get hasAlt(): boolean {
    return strip(this.alt ?? "") !== ""
  }
}
