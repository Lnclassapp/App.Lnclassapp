import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { User } from "@lnclass/domain/identity/entities/user"
import { DeleteUserPolicy } from "@lnclass/domain/identity/policies/delete-user-policy"
import { IssuePinRecoveryCodePolicy } from "@lnclass/domain/identity/policies/issue-pin-recovery-code-policy"
import { ReadUserPolicy } from "@lnclass/domain/identity/policies/read-user-policy"
import { ResetSecondFactorPolicy } from "@lnclass/domain/identity/policies/reset-second-factor-policy"
import { isBlank, strip } from "@lnclass/domain/identity/validation"
import { type AccountLookupModel, AccountLookupQueryParams, type LookupAccount } from "#contracts/teams/account-lookups.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { AccountLookupQuery, type AccountLookupQueryRow } from "#server/infrastructure/identity/queries/account-lookup-query.ts"

export default (router: Router): void => {
  router.get("/api/teams/accounts", team(), async (c) => {
    const { actor } = c.var
    return sendResult(c, new ReadUserPolicy().call({ actor }), async (): Promise<AccountLookupModel> => {
      const contact = strip(readQuery(c, AccountLookupQueryParams).contact)
      const row = isBlank(contact) ? null : await new AccountLookupQuery().call({ contact, viewerId: actor.userId })
      return { contact, account: row && accountModel(row, actor) }
    })
  })
}

/** Les gestes suivent le sous-rôle (ADR-0038) : content n'en a aucun, field aucun sur un membre de l'équipe (B-001) ; personne sur son propre compte. */
function accountModel(row: AccountLookupQueryRow, actor: Actor): LookupAccount {
  const { publicId, displayName, ownAccount, photoVersion } = row
  const { isStudent, isTeam, role, teamRole } = new User({ role: row.role, teamRole: row.teamRole })
  const target = { id: null, isStudent, isTeam }
  return {
    publicId,
    displayName,
    photoUrl: photoVersion && `/accounts/${publicId}/photo?v=${encodeURIComponent(photoVersion)}`,
    role: role as LookupAccount["role"],
    ownAccount,
    classroomName: isStudent ? row.classroomName : null,
    teamRole: teamRole as LookupAccount["teamRole"],
    secondFactorConfirmed: isTeam && row.secondFactorConfirmed,
    canIssueCode: !ownAccount && new IssuePinRecoveryCodePolicy().call({ actor, target }).ok,
    canResetSecondFactor: !ownAccount && new ResetSecondFactorPolicy().call({ actor, target }).ok,
    canDelete: !ownAccount && isStudent && new DeleteUserPolicy().call({ actor }).ok,
  }
}
