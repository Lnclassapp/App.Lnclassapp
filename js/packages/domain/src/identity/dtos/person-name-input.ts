import { squish } from "../../shared/natural-key.ts"
import { User } from "../entities/user.ts"
import { Validated } from "../validation.ts"

export type PersonNameFields = { readonly lastName?: string | null; readonly firstName?: string | null }

/** Base des saisies qui portent un nom et des prénoms (ADR-0037). */
export class PersonNameInput extends Validated {
  static readonly modelKey: string = "dtos/identity/person_name_input"
  static readonly NAME_FORMAT = User.NAME_FORMAT

  readonly lastName: string | null
  readonly firstName: string | null

  constructor({ lastName = null, firstName = null }: PersonNameFields = {}) {
    super()
    this.lastName = lastName === null ? null : squish(lastName)
    this.firstName = firstName === null ? null : squish(firstName)
  }

  protected validate(): void {
    this.requireName("last_name", this.lastName, 50, PersonNameInput.NAME_FORMAT)
    this.requireName("first_name", this.firstName, 80, PersonNameInput.NAME_FORMAT)
  }
}
