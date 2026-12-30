import { StaffPosition } from "../../school/entities/staff-position.ts"
import { contactEntry, Validated } from "../validation.ts"

export type SchoolStaffInvitationFields = {
  readonly contact?: string | null
  readonly position?: string | null
  readonly schoolPublicId?: string | null
}

export class SchoolStaffInvitationInput extends Validated {
  static readonly modelKey = "dtos/identity/school_staff_invitation_input"

  readonly contact: string | null
  readonly position: string | null
  /** Tiré de l'adresse de la fiche par la route, jamais du formulaire. L'erreur school: ["inactive"] du use case (ADR-0065) se dit en tête de la modale. */
  readonly schoolPublicId: string | null
  readonly rawContact: string

  constructor(fields: SchoolStaffInvitationFields = {}) {
    super()
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(fields.contact))
    this.position = fields.position ?? null
    this.schoolPublicId = fields.schoolPublicId ?? null
  }

  /** Une des quatre fonctions, obligatoire (ADR-0092, réponse DIR-4 du porteur). */
  protected validate(): void {
    this.requireContact(this.contact, this.rawContact)
    if (!StaffPosition.isValid(this.position)) this.errors.add("position", "blank")
  }
}
