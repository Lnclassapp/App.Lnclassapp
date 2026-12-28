import { databaseTransaction } from "@lnclass/db"
import { TeamInvitationInput } from "@lnclass/domain/identity/dtos/team-invitation-input"
import { InviteTeamPolicy } from "@lnclass/domain/identity/policies/invite-team-policy"
import { type Invited, InviteTeamMember } from "@lnclass/domain/identity/use-cases/invite-team-member"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type CreatedInvitation, TeamInvitationBody } from "#contracts/teams/invitations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

export default (router: Router): void => {
  // Rien à lire de plus que le droit d'inviter : le formulaire est vide.
  router.get("/api/teams/invitations/new", team(), (c) => sendResult(c, new InviteTeamPolicy().call({ actor: c.var.actor }), () => ({})))

  // Le lien n'est écrit que dans cette réponse, jamais dans le message.
  router.post("/api/teams/invitations", team(), secret(), async (c) => {
    const { contact = null, team_role: teamRole = null } = await readJson(c, TeamInvitationBody)
    const dto = new TeamInvitationInput({ contact, teamRole })
    const result = await new InviteTeamMember({
      invitations: new InvitationRepository(),
      users: new UserRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new InviteTeamPolicy(),
      digestKey: secretDigestKey(),
      clock: systemClock,
    }).call({ actor: c.var.actor, dto })
    const invited = ({ invitation, token }: Invited) => {
      const created: CreatedInvitation = {
        contact: (invitation.contact.match(/\d{2}/g) ?? []).join(" "),
        teamRole: invitation.teamRole,
        url: `${baseUrl(c)}/invitations/${token}`,
      }
      return { ...created, flash: flashOf({ notice: t("teams.invitations.create.created") }) }
    }
    return sendResult(c, result, invited, { input: dto })
  })
}
