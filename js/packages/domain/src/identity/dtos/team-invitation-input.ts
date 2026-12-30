import { User } from "../entities/user.ts"
import { contactEntry, Validated } from "../validation.ts"

export class TeamInvitationInput extends Validated {
  static readonly modelKey = "dtos/identity/team_invitation_input"

  readonly contact: string | null
  readonly teamRole: string | null
  readonly rawContact: string

  constructor({ contact, teamRole = null }: { readonly contact?: string | null; readonly teamRole?: string | null } = {}) {
    super()
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(contact))
    this.teamRole = teamRole
  }

  protected validate(): void {
    this.requireInclusion("team_role", this.teamRole, User.TEAM_ROLES)
    this.requireContact(this.contact, this.rawContact)
  }
}
