import type { Errors } from "../../shared/errors.ts"
import { squish } from "./ruby-text.ts"
import { saved, Validation } from "./validation.ts"

/** Série du second cycle ; son slug figé (a, a1, a2, c, d) est la clé de la génération et des imports. */
export class Series {
  static readonly SLUGS = ["a", "a1", "a2", "c", "d"] as const
  static readonly NAME_MAX = 10

  readonly #id: number | null
  readonly #slug: string | null
  readonly name: string
  readonly errors: Errors

  constructor(input: { id?: number | null; slug?: string | null; name: string | null }) {
    this.#id = input.id ?? null
    this.#slug = input.slug ?? null
    this.name = squish(input.name ?? "")
    this.errors = new Validation().text("name", this.name, Series.NAME_MAX).errors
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
