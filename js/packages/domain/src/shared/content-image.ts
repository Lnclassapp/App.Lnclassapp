import { strip } from "./natural-key.ts"

/** Une image d'un contenu pédagogique. ownerId : la fiche ou la question qui la cite, null entre l'envoi et l'enregistrement. */
export class ContentImage {
  /** Ce que lit ImageHeader : ni GIF, ni WebP animé, ni SVG. */
  static readonly CONTENT_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"]
  /** L'élève révise sur téléphone, avec peu de données : 300 Ko au plus par image. */
  static readonly MAX_KILOBYTES = 300
  static readonly MAX_BYTES = 300 * 1024
  static readonly MAX_SIDE = 1200
  /** Plafond anti-abus, pas une limite métier : le nombre d'images dépend de la leçon. */
  static readonly MAX_PER_ESSENTIAL = 30
  static readonly ALT_MAX = 150

  readonly publicId: string
  readonly id: number | null
  readonly ownerId: number | null
  readonly alt: string | null
  readonly contentType: string | null
  readonly byteSize: number | null
  readonly width: number | null
  readonly height: number | null

  constructor(fields: {
    publicId: string
    id?: number | null
    ownerId?: number | null
    alt?: string | null
    contentType?: string | null
    byteSize?: number | null
    width?: number | null
    height?: number | null
  }) {
    this.publicId = fields.publicId
    this.id = fields.id ?? null
    this.ownerId = fields.ownerId ?? null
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
