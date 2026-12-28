import { type PersonNameFields, PersonNameInput } from "../../identity/dtos/person-name-input.ts"
import { User } from "../../identity/entities/user.ts"
import { contactEntry } from "../../identity/validation.ts"
import { isBlank, strip } from "../../shared/natural-key.ts"
import { InviteCode } from "../entities/invite-code.ts"
import { JoinCode } from "../entities/join-code.ts"
import { SignupSource } from "../entities/signup-source.ts"

/** Identifiants publics et slugs (ADR-0029) : toute autre forme (octet nul, espaces…) est oubliée avant la base. */
const PUBLIC_ID = /^[\w-]{1,64}$/
/** Jeton d'un lien /c/<jeton> (ADR-0085 §4.1). */
const LINK_TOKEN = /^[0-9a-f]{12}$/

export type StudentRegistrationFields = PersonNameFields & {
  readonly gender?: string | null
  readonly contact?: string | null
  readonly pin?: string | null
  readonly pinConfirmation?: string | null
  readonly drenaPublicId?: string | null
  readonly schoolPublicId?: string | null
  readonly levelSlug?: string | null
  readonly classroomPublicId?: string | null
  readonly linkToken?: string | null
  readonly joinCode?: string | null
  readonly arrivalSource?: string | null
  readonly inviteCode?: string | null
}

/** Inscription d'un élève : la classe vient du code de classe, du jeton d'un lien, ou d'un choix dans la cascade. */
export class StudentRegistrationInput extends PersonNameInput {
  static override readonly modelKey: string = "dtos/classroom/student_registration_input"
  static readonly PUBLIC_ID = PUBLIC_ID
  static readonly LINK_TOKEN = LINK_TOKEN

  readonly gender: string | null
  readonly contact: string | null
  readonly rawContact: string
  readonly pin: string | null
  readonly pinConfirmation: string | null
  readonly drenaPublicId: string | null
  readonly schoolPublicId: string | null
  readonly levelSlug: string | null
  readonly classroomPublicId: string | null
  /** Porté par un champ caché, seulement quand la classe vient d'un lien ; mal formé, il est oublié. */
  readonly linkToken: string | null
  /** Le code de classe tapé : normalisé, jamais jugé ici ; le use case dit s'il est inconnu. Coupé : une saisie démesurée n'est jamais gardée. */
  readonly joinCode: string | null
  /** L'étiquette du lien (?s=) et le code d'invitation (?i=) : déclaratifs, jamais un droit. */
  readonly arrivalSource: typeof SignupSource.QR_TAG | null
  readonly inviteCode: string | null

  constructor(fields: StudentRegistrationFields = {}) {
    super(fields)
    const { contact, raw } = contactEntry(fields.contact)
    const joinCode = [...JoinCode.normalize(fields.joinCode)].slice(0, JoinCode.LENGTH * 2).join("")
    const inviteCode = InviteCode.normalize(fields.inviteCode)

    this.gender = fields.gender ?? null
    this.contact = contact
    this.rawContact = raw
    this.pin = fields.pin ?? null
    this.pinConfirmation = fields.pinConfirmation ?? null
    this.drenaPublicId = publicIdOrNull(fields.drenaPublicId)
    this.schoolPublicId = publicIdOrNull(fields.schoolPublicId)
    this.levelSlug = publicIdOrNull(fields.levelSlug)
    this.classroomPublicId = publicIdOrNull(fields.classroomPublicId)
    this.linkToken = StudentRegistrationInput.normalizeLinkToken(fields.linkToken ?? null)
    this.joinCode = isBlank(joinCode) ? null : joinCode
    this.arrivalSource = fields.arrivalSource === SignupSource.QR_TAG ? SignupSource.QR_TAG : null
    this.inviteCode = InviteCode.isValid(inviteCode) ? inviteCode : null
  }

  /** « 0A1B… » recopié → « 0a1b… » ; un ancien code de classe ou toute autre forme → null, sans recherche. */
  static normalizeLinkToken(raw: string | null): string | null {
    const token = strip(raw ?? "").toLowerCase()
    return LINK_TOKEN.test(token) ? token : null
  }

  protected override validate(): void {
    super.validate()
    this.requireInclusion("gender", this.gender, User.GENDERS)
    this.requirePin("pin", this.pin)
    this.requirePinConfirmation(this.pin, this.pinConfirmation)
    this.requireContact(this.contact, this.rawContact)
    // Avec un jeton ou un code, le use case juge la classe ; la DRENA, l'établissement et le niveau, toujours (ADR-0085 §4.2).
    if (this.linkToken === null && this.joinCode === null) this.requirePresence("classroom_public_id", this.classroomPublicId)
  }
}

const publicIdOrNull = (value: string | null | undefined): string | null => (value != null && PUBLIC_ID.test(value) ? value : null)
