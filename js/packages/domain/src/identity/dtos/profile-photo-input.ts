import type { ErrorEntry } from "../../shared/errors.ts"
import { ImageHeader } from "../../shared/image-header.ts"
import { ProfilePhoto } from "../entities/profile-photo.ts"
import { Validated } from "../validation.ts"

/** Un fichier téléversé : son poids est connu avant toute lecture. */
export type PhotoFile = { readonly size: number; read(): Uint8Array }

type Facts = NonNullable<ReturnType<typeof ImageHeader.read>>

/** contentType, width, height, data et byteSize ne se lisent qu'après isValid : le format, les dimensions et les octets gardés (sans Exif, XMP ni IPTC). */
export class ProfilePhotoInput extends Validated {
  static readonly modelKey = "dtos/identity/profile_photo_input"

  readonly photo: PhotoFile | null
  #bytes: Uint8Array | undefined
  #facts: Facts | null | undefined
  #data: Uint8Array | undefined

  constructor({ photo = null }: { readonly photo?: PhotoFile | null } = {}) {
    super()
    this.photo = photo
  }

  get contentType(): string {
    return ProfilePhoto.CONTENT_TYPES[this.#image.format]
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
  protected validate(): void {
    const error = this.photo === null ? "blank" : this.#refusal(this.photo)
    if (error) this.errors.add("photo", error)
  }

  #refusal(photo: PhotoFile): ErrorEntry | null {
    if (photo.size > ProfilePhoto.MAX_BYTES) return { code: "too_large", count: ProfilePhoto.MAX_MEGABYTES }
    // Fail closed : un flux incomplet ou mal formé n'est pas une image, et les octets gardés sont relus sans métadonnées.
    if (this.#read() === null || ImageHeader.read(this.data)?.metadata !== false) return "unsupported"
    return Math.max(this.width, this.height) > ProfilePhoto.MAX_SIDE ? { code: "too_wide", count: ProfilePhoto.MAX_SIDE } : null
  }

  #read(): Facts | null {
    if (this.#facts === undefined) this.#facts = ImageHeader.read(this.#content)
    return this.#facts
  }

  get #image(): Facts {
    const facts = this.#read()
    if (facts === null) throw new Error("photo illisible : isValid d'abord")
    return facts
  }

  get #content(): Uint8Array {
    if (this.photo === null) throw new Error("photo absente : isValid d'abord")
    this.#bytes ??= this.photo.read()
    return this.#bytes
  }
}
