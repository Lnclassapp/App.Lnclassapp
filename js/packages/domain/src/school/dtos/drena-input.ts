import { Errors } from "../../shared/errors.ts"
import { charLength, presence, squish } from "../../shared/natural-key.ts"
import { Drena } from "../entities/drena.ts"

/** Nom d'une DRENA, saisi par l'équipe. Un nom fait d'espaces n'est pas un nom : il vaut null. */
export class DrenaInput {
  static readonly modelKey = "dtos/school/drena_input"

  readonly name: string | null
  readonly errors = new Errors()

  constructor(attributes: { name?: string | null | undefined } = {}) {
    this.name = presence(squish(attributes.name ?? ""))
    if (this.name === null) {
      this.errors.add("name", "blank")
      return
    }
    if (charLength(this.name) > Drena.NAME_MAX) this.errors.add("name", { code: "too_long", count: Drena.NAME_MAX })
    // Sans lettre ni chiffre latin (« ??? »), le slug serait « drena » nu.
    if (Drena.slugFor(this.name) === null) this.errors.add("name", "invalid")
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
