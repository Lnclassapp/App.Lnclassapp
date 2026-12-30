import { SchoolCode } from "../../school/entities/school-code.ts"
import { StaffPosition } from "../../school/entities/staff-position.ts"
import { User } from "../entities/user.ts"
import { contactEntry } from "../validation.ts"
import { type PersonNameFields, PersonNameInput } from "./person-name-input.ts"

export type SchoolStaffRegistrationFields = PersonNameFields & {
  readonly gender?: string | null
  readonly contact?: string | null
  readonly pin?: string | null
  readonly pinConfirmation?: string | null
  readonly schoolCode?: string | null
  readonly position?: string | null
}

export class SchoolStaffRegistrationInput extends PersonNameInput {
  static override readonly modelKey: string = "dtos/identity/school_staff_registration_input"

  readonly gender: string | null
  readonly contact: string | null
  readonly pin: string | null
  readonly pinConfirmation: string | null
  /** « k7m 4QZ » → « k7m4qz » ; la saisie brute reste pour le re-rendu. */
  readonly schoolCode: string
  readonly position: string | null
  readonly rawContact: string
  readonly rawSchoolCode: string

  constructor(fields: SchoolStaffRegistrationFields = {}) {
    super(fields)
    this.gender = fields.gender ?? null
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(fields.contact))
    this.pin = fields.pin ?? null
    this.pinConfirmation = fields.pinConfirmation ?? null
    this.rawSchoolCode = fields.schoolCode ?? ""
    this.schoolCode = SchoolCode.normalize(this.rawSchoolCode)
    this.position = fields.position ?? null
  }

  protected override validate(): void {
    super.validate()
    this.requireInclusion("gender", this.gender, User.GENDERS)
    this.requirePin("pin", this.pin)
    this.requirePinConfirmation(this.pin, this.pinConfirmation)
    this.requireContact(this.contact, this.rawContact)
    // La forme seule, sans recherche (ADR-0057).
    this.requireFormat("school_code", this.schoolCode, SchoolCode.isValid)
    // Une des quatre fonctions, obligatoire (réponse DIR-4 du porteur) ; une valeur forgée se dit comme un oubli.
    if (!StaffPosition.isValid(this.position)) this.errors.add("position", "blank")
  }
}
