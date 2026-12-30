import { Errors } from "../../shared/errors.ts"

/** Identifiants publics (ADR-0029) : toute autre forme (octet nul, espaces…) est oubliée avant la base. */
const PUBLIC_ID = /^[\w-]{1,64}$/

const publicIdOrNull = (value: string | null | undefined): string | null => (value && PUBLIC_ID.test(value) ? value : null)

/** L'enseignant choisit une DRENA, puis un de ses établissements (ADR-0083 §4.3). */
export class SchoolJoinInput {
  static readonly modelKey = "dtos/school/school_join_input"
  static readonly PUBLIC_ID = PUBLIC_ID

  readonly drenaPublicId: string | null
  readonly schoolPublicId: string | null
  readonly errors = new Errors()

  constructor(attributes: { drenaPublicId?: string | null | undefined; schoolPublicId?: string | null | undefined }) {
    this.drenaPublicId = publicIdOrNull(attributes.drenaPublicId)
    this.schoolPublicId = publicIdOrNull(attributes.schoolPublicId)
    if (this.drenaPublicId === null) this.errors.add("drena_public_id", "blank")
    if (this.schoolPublicId === null) this.errors.add("school_public_id", "blank")
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  toH(): { drenaPublicId: string | null; schoolPublicId: string | null } {
    return { drenaPublicId: this.drenaPublicId, schoolPublicId: this.schoolPublicId }
  }
}
