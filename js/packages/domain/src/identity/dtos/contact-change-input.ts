import { contactEntry, Validated } from "../validation.ts"

export type ContactChangeFields = {
  readonly currentPin?: string | null
  readonly contact?: string | null
  readonly contactConfirmation?: string | null
  readonly ip?: string | null
  readonly userAgent?: string | null
}

export class ContactChangeInput extends Validated {
  static readonly modelKey = "dtos/identity/contact_change_input"

  readonly currentPin: string | null
  readonly contact: string | null
  readonly contactConfirmation: string | null
  readonly ip: string | null
  readonly userAgent: string | null
  /** La saisie telle quelle, re-affichée après un refus : un numéro hors format se normalise en null. */
  readonly rawContact: string
  readonly rawContactConfirmation: string

  constructor(fields: ContactChangeFields = {}) {
    super()
    this.currentPin = fields.currentPin ?? null
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(fields.contact))
    ;({ contact: this.contactConfirmation, raw: this.rawContactConfirmation } = contactEntry(fields.contactConfirmation))
    this.ip = fields.ip ?? null
    this.userAgent = fields.userAgent ?? null
  }

  protected validate(): void {
    this.requirePin("current_pin", this.currentPin)
    this.requireContact(this.contact, this.rawContact)
    // « 07 11 22 33 44 » confirme « 0711223344 » ; un numéro déjà refusé n'a pas d'erreur de confirmation en plus.
    if (this.contact !== null && this.contactConfirmation !== this.contact) this.errors.add("contact_confirmation", "confirmation")
  }
}
