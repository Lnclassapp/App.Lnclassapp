import type { Errors } from "../../shared/errors.ts"
import { squish } from "./ruby-text.ts"
import { saved, Validation } from "./validation.ts"

/** Niveau scolaire ; son slug figé (6eme … tle) est la clé de la génération des classes et des imports. */
export class Level {
  static readonly CYCLES = ["first", "second"] as const
  static readonly SLUGS = ["6eme", "5eme", "4eme", "3eme", "2nde", "1ere", "tle"] as const
  static readonly NAME_MAX = 20

  readonly #id: number | null
  readonly #slug: string | null
  readonly name: string
  readonly position: number | null
  readonly cycle: string | null
  readonly errors: Errors

  constructor(input: { id?: number | null; slug?: string | null; name: string | null; position?: number | null; cycle?: string | null }) {
    this.#id = input.id ?? null
    this.#slug = input.slug ?? null
    this.name = squish(input.name ?? "")
    this.position = input.position ?? null
    this.cycle = input.cycle ?? null
    this.errors = new Validation()
      .text("name", this.name, Level.NAME_MAX)
      .integer("position", this.position, "greater_than_or_equal_to", 0)
      .included("cycle", this.cycle, Level.CYCLES).errors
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

  get isFirstCycle(): boolean {
    return this.cycle === "first"
  }
}
