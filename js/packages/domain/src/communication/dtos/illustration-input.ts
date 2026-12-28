import { Errors } from "../../shared/errors.ts"
import { charLength, squish } from "../../shared/natural-key.ts"
import { Illustration } from "../entities/illustration.ts"

/** Un fichier téléversé : son poids est connu avant toute lecture ; read rend toujours le fichier entier. */
export type UploadedFile = { readonly size: number; read(): Uint8Array }

/**
 * La saisie d'une illustration de l'équipe : son nom, et à l'ajout le fichier SVG. Le renommage ne porte que le nom. Les raisons
 * de la lecture du dessin (unsafe, not_svg, empty) se rédigent comme celles du fichier, sous la même clé.
 */
export class IllustrationInput {
  static readonly modelKey = "dtos/communication/illustration_input"

  errors = new Errors()
  readonly name: string
  readonly file: UploadedFile | null

  constructor({ name = null, file = null }: { name?: string | null; file?: UploadedFile | null } = {}) {
    this.name = squish(name ?? "")
    this.file = file
  }

  isValid(context?: "add"): boolean {
    this.errors = new Errors()
    if (this.name === "") this.errors.add("name", "blank")
    if (charLength(this.name) > Illustration.NAME_MAX) this.errors.add("name", { code: "too_long", count: Illustration.NAME_MAX })
    if (context === "add") this.#requireLightFile()
    return this.errors.empty
  }

  /** Les octets du fichier, après isValid("add") : jamais plus de MAX_BYTES, même d'un flux au poids annoncé trompeur. */
  get bytes(): Uint8Array {
    if (this.file === null) throw new Error("aucun fichier envoyé")
    return this.file.read().subarray(0, Illustration.MAX_BYTES)
  }

  /** Le poids est vérifié avant toute lecture : un fichier trop lourd n'est jamais lu. */
  #requireLightFile(): void {
    if (this.file === null) this.errors.add("file", "blank")
    else if (this.file.size > Illustration.MAX_BYTES) this.errors.add("file", { code: "too_heavy", count: Illustration.MAX_BYTES / 1024 })
  }
}
