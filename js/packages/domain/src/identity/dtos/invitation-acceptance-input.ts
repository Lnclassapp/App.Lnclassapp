import { User } from "../entities/user.ts"
import { type PersonNameFields, PersonNameInput } from "./person-name-input.ts"

export type InvitationAcceptanceFields = PersonNameFields & {
  readonly gender?: string | null
  readonly pin?: string | null
  readonly pinConfirmation?: string | null
}

export class InvitationAcceptanceInput extends PersonNameInput {
  static override readonly modelKey: string = "dtos/identity/invitation_acceptance_input"

  readonly gender: string | null
  readonly pin: string | null
  readonly pinConfirmation: string | null

  constructor(fields: InvitationAcceptanceFields = {}) {
    super(fields)
    this.gender = fields.gender ?? null
    this.pin = fields.pin ?? null
    this.pinConfirmation = fields.pinConfirmation ?? null
  }

  protected override validate(): void {
    super.validate()
    this.requireInclusion("gender", this.gender, User.GENDERS)
    this.requirePin("pin", this.pin)
    this.requirePinConfirmation(this.pin, this.pinConfirmation)
  }
}
