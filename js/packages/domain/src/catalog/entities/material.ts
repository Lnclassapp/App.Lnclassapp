import type { Errors } from "../../shared/errors.ts"
import { squish } from "./ruby-text.ts"
import { saved, Validation } from "./validation.ts"

/** Matière ; sa catégorie obligatoire porte l'icône et la couleur, jamais le nom. */
export class Material {
  static readonly CATEGORIES = ["literature", "science", "other"] as const
  static readonly NAME_MAX = 40
  static readonly SHORTNAME_MAX = 10

  readonly #id: number | null
  readonly #slug: string | null
  readonly name: string
  readonly shortname: string | null
  readonly category: string | null
  readonly errors: Errors

  constructor(input: { id?: number | null; slug?: string | null; name: string | null; shortname: string | null; category: string | null }) {
    this.#id = input.id ?? null
    this.#slug = input.slug ?? null
    this.name = squish(input.name ?? "")
    this.shortname = input.shortname === null ? null : squish(input.shortname)
    this.category = input.category
    this.errors = new Validation()
      .text("name", this.name, Material.NAME_MAX)
      .text("shortname", this.shortname, Material.SHORTNAME_MAX)
      .included("category", this.category, Material.CATEGORIES).errors
  }

  /** Lever plutôt que rendre null : lire l'id ou le slug de ce qui n'est pas enregistré est une faute de programmation. */
  get id(): number {
    return saved(this.#id)
  }

  get slug(): string {
    return saved(this.#slug)
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
