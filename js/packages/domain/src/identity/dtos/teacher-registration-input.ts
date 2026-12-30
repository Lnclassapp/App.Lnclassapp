import { ReferralToken } from "../entities/referral-token.ts"
import { User } from "../entities/user.ts"
import { contactEntry } from "../validation.ts"
import { type PersonNameFields, PersonNameInput } from "./person-name-input.ts"

/** Identifiants publics (ADR-0029) : toute autre forme (octet nul, espaces…) est oubliée avant la base. */
const PUBLIC_ID = /^[\w-]{1,64}$/

const publicIdOrNull = (value: string | null | undefined): string | null => (value && PUBLIC_ID.test(value) ? value : null)

export type TeacherRegistrationFields = PersonNameFields & {
  readonly gender?: string | null
  readonly contact?: string | null
  readonly pin?: string | null
  readonly drenaPublicId?: string | null
  readonly schoolPublicId?: string | null
  readonly materialSlug?: string | null
  readonly inviteToken?: string | null
}

export class TeacherRegistrationInput extends PersonNameInput {
  static override readonly modelKey: string = "dtos/identity/teacher_registration_input"
  static readonly PUBLIC_ID = PUBLIC_ID

  readonly gender: string | null
  readonly contact: string | null
  readonly pin: string | null
  readonly drenaPublicId: string | null
  readonly schoolPublicId: string | null
  readonly materialSlug: string | null
  /** Jeton d'un lien /i/<jeton> (ADR-0083 §4.1), porté par un champ caché ; mal formé, il est oublié. */
  readonly inviteToken: string | null
  readonly rawContact: string

  constructor(fields: TeacherRegistrationFields = {}) {
    super(fields)
    this.gender = fields.gender ?? null
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(fields.contact))
    this.pin = fields.pin ?? null
    this.drenaPublicId = publicIdOrNull(fields.drenaPublicId)
    this.schoolPublicId = publicIdOrNull(fields.schoolPublicId)
    this.materialSlug = fields.materialSlug ?? null
    this.inviteToken = ReferralToken.normalize(fields.inviteToken)
  }

  protected override validate(): void {
    super.validate()
    this.requireInclusion("gender", this.gender, User.GENDERS)
    this.requirePin("pin", this.pin)
    this.requirePresence("material_slug", this.materialSlug)
    this.requireContact(this.contact, this.rawContact)
    // Avec un jeton, l'établissement vient du lien et le use case le juge.
    if (this.inviteToken !== null) return
    this.requirePresence("drena_public_id", this.drenaPublicId)
    this.requirePresence("school_public_id", this.schoolPublicId)
  }
}
