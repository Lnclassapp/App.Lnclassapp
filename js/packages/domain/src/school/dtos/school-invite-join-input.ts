import { Errors } from "../../shared/errors.ts"

/** Les jetons sont 12 caractères hexadécimaux (ADR-0063, 0083) : toute autre forme est oubliée avant la base. */
const TOKEN = /^[0-9a-f]{12}$/

/** Rejoindre un établissement par son lien d'invitation. */
export class SchoolInviteJoinInput {
  static readonly modelKey = "dtos/school/school_invite_join_input"
  static readonly TOKEN = TOKEN

  readonly token: string | null
  readonly errors = new Errors()

  constructor(attributes: { token?: string | null | undefined }) {
    this.token = attributes.token && TOKEN.test(attributes.token) ? attributes.token : null
    if (this.token === null) this.errors.add("token", "blank")
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  toH(): { token: string | null } {
    return { token: this.token }
  }
}
