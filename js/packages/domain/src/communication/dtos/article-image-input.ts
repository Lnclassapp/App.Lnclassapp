import { type ErrorEntry, Errors } from "../../shared/errors.ts"
import { type ImageFacts, ImageHeader } from "../../shared/image-header.ts"
import { ArticleImage } from "../entities/article-image.ts"
import type { UploadedFile } from "./illustration-input.ts"

/** Les plafonds de l'image reçue ; heavyLimit : la limite de poids que dit le message, en Mo ou en Ko. */
export type ImageCaps = { readonly maxBytes: number; readonly maxSide: number; readonly heavyLimit: number }

/**
 * Des images que Lnclass reconnaît sans les accepter : GIF, WebP animé, HEIC/AVIF d'un téléphone, SVG. Leur raison est le format ;
 * tout autre fichier que ImageHeader ne lit pas est « illisible ».
 */
const OTHER_FORMATS = [/^GIF8[79]a/, /^RIFF.{4}WEBP.*ANIM/s, /^.{4}ftyp(heic|heix|hevc|mif1|msf1|avif)/s, /^[\t-\r ]*(<\?xml|<svg)/]

/** L'image d'article envoyée : format lu dans les octets, 1 Mo et 1600 px au plus ; octets gardés sans métadonnées. */
export class ArticleImageInput {
  static readonly modelKey: string = "dtos/communication/article_image_input"

  errors = new Errors()
  readonly file: UploadedFile | null
  protected readonly caps: ImageCaps = {
    maxBytes: ArticleImage.MAX_BYTES,
    maxSide: ArticleImage.MAX_SIDE,
    heavyLimit: ArticleImage.MAX_MEGABYTES,
  }
  #bytes: Uint8Array | undefined
  #facts: ImageFacts | null | undefined
  #data: Uint8Array | undefined

  constructor({ file = null }: { file?: UploadedFile | null } = {}) {
    this.file = file
  }

  get isValid(): boolean {
    this.errors = new Errors()
    const error = this.#refusal()
    if (error !== null) this.errors.add("file", error)
    return this.errors.empty
  }

  // Lisibles seulement après isValid : le format, les dimensions et les octets gardés (sans Exif, XMP ni IPTC).
  get contentType(): string {
    return `image/${this.#image.format}`
  }

  get width(): number {
    return this.#image.width
  }

  get height(): number {
    return this.#image.height
  }

  get data(): Uint8Array {
    this.#data ??= ImageHeader.strip(this.#content)
    return this.#data
  }

  get byteSize(): number {
    return this.data.length
  }

  /** Le poids est vérifié avant toute lecture : un fichier de plusieurs Mo n'est jamais chargé en mémoire. */
  #refusal(): ErrorEntry | null {
    if (this.file === null) return "blank"
    if (this.file.size > this.caps.maxBytes) return { code: "too_heavy", count: this.caps.heavyLimit }
    const facts = this.#read
    // Fail closed : un flux incomplet ou mal formé n'est pas une image, et les octets gardés sont relus sans métadonnées.
    if (facts === null || ImageHeader.read(this.data)?.metadata !== false) return this.#isOtherFormat ? "content_type" : "unreadable"

    return Math.max(facts.width, facts.height) > this.caps.maxSide ? { code: "too_large", count: this.caps.maxSide } : null
  }

  get #isOtherFormat(): boolean {
    const text = new TextDecoder("latin1").decode(this.#content)
    return OTHER_FORMATS.some((format) => format.test(text))
  }

  get #read(): ImageFacts | null {
    if (this.#facts === undefined) this.#facts = ImageHeader.read(this.#content)
    return this.#facts
  }

  get #image(): ImageFacts {
    const facts = this.#read
    if (facts === null) throw new Error("image illisible")
    return facts
  }

  get #content(): Uint8Array {
    if (this.file === null) throw new Error("aucune image envoyée")
    this.#bytes ??= this.file.read()
    return this.#bytes
  }
}
