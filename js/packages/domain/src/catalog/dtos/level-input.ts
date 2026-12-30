import type { Errors } from "../../shared/errors.ts"
import { Level } from "../entities/level.ts"
import { parseInteger, squish } from "../entities/ruby-text.ts"
import { Validation } from "../entities/validation.ts"

// Au-delà, la colonne integer refuserait la valeur. Le signe est une règle de l'entité.
const POSITION_MAX = 999

/** Forme d'un niveau saisi par l'équipe. */
export class LevelInput {
  static readonly modelKey = "dtos/catalog/level_input"
  static readonly POSITION_MAX = POSITION_MAX

  readonly name: string | null
  /** Gardée telle que saisie : un texte ne devient pas zéro, et la modale en 422 le réaffiche. */
  readonly position: string | null
  readonly cycle: string | null
  readonly errors: Errors

  constructor(
    attributes: { name?: string | null | undefined; position?: string | null | undefined; cycle?: string | null | undefined } = {},
  ) {
    this.name = attributes.name == null ? null : squish(attributes.name)
    this.position = attributes.position ?? null
    this.cycle = attributes.cycle ?? null
    this.errors = new Validation()
      .text("name", this.name, Level.NAME_MAX)
      .integer("position", this.position, "less_than_or_equal_to", POSITION_MAX)
      .included("cycle", this.cycle, Level.CYCLES).errors
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  /** Lu sur une saisie valide : la position est alors un entier écrit en chiffres. */
  get levelAttributes(): { name: string | null; position: number | null; cycle: string | null } {
    return { name: this.name, position: parseInteger(this.position ?? ""), cycle: this.cycle }
  }
}
