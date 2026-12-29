import { Errors } from "../../shared/errors.ts"
import { charLength, parameterize, presence, squish } from "../../shared/natural-key.ts"
import { UNSET } from "./unset.ts"

/** Direction régionale. Un champ non fourni vaut null : id, publicId et slug n'existent qu'une fois enregistrés. */
export class Drena {
  static readonly NAME_MAX = 80
  static readonly SLUG_PREFIX = "drena"

  readonly id: number
  readonly publicId: string
  readonly slug: string
  #name: string = UNSET

  constructor(attributes: { id?: number | null; publicId?: string | null; slug?: string | null; name?: string | null }) {
    this.id = attributes.id ?? UNSET
    this.publicId = attributes.publicId ?? UNSET
    this.slug = attributes.slug ?? UNSET
    this.name = attributes.name ?? UNSET
  }

  get name(): string {
    return this.#name
  }

  set name(value: string | null) {
    this.#name = value === null ? UNSET : squish(value)
  }

  /**
   * Seule règle du slug, au formulaire comme à l'import : « Bouaké 1 » → « drena-bouake-1 ».
   * null pour un nom sans lettre ni chiffre latin, qui ne distinguerait pas la DRENA.
   */
  static slugFor(name: string | null): string | null {
    const base = parameterize(name ?? "")
    return base ? `${Drena.SLUG_PREFIX}-${base}` : null
  }

  /** Clé de résolution d'un import : le slug figé, ou celui que donnerait le nom. */
  get key(): string | null {
    return presence(this.slug) ?? Drena.slugFor(this.name)
  }

  get errors(): Errors {
    const errors = new Errors()
    if (!presence(this.name)) errors.add("name", "blank")
    else if (charLength(this.name) > Drena.NAME_MAX) errors.add("name", { code: "too_long", count: Drena.NAME_MAX })
    return errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
