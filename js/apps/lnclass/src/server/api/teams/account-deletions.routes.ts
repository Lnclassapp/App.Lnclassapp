import { databaseTransaction } from "@lnclass/db"
import { DeletionRequestInput } from "@lnclass/domain/identity/dtos/deletion-request-input"
import { DeleteUserPolicy } from "@lnclass/domain/identity/policies/delete-user-policy"
import { AnonymizeUser } from "@lnclass/domain/identity/use-cases/anonymize-user"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type AccountDeleted, AccountDeletionBody, type NewAccountDeletionModel } from "#contracts/teams/account-deletions.ts"
import { t } from "#i18n/server.ts"
import { secondFactorRepository } from "#server/api/identity/second-factor-repository.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { UsageDataEraser } from "#server/infrastructure/analytics/repositories/usage-data-eraser.ts"
import { LearningDataEraser } from "#server/infrastructure/assessment/repositories/learning-data-eraser.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { PushDataEraser } from "#server/infrastructure/communication/repositories/push-data-eraser.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { DeletionRequestRepository } from "#server/infrastructure/identity/repositories/deletion-request-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { deletableStudent } from "./deletable-student.ts"

export default (router: Router): void => {
  // ADR-0036, amendement 2 : la date de la demande enregistrée à sa réception, s'il y en a une, est reprise.
  router.get("/api/teams/accounts/:user_public_id/deletion/new", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const request = await new DeletionRequestRepository().pendingFor({ userId: account.id })
    const { publicId, displayName } = account
    const today = toCalendarDate(systemClock.now())
    return c.json({ publicId, displayName, requestedOn: request?.requestedOn ?? null, today } satisfies NewAccountDeletionModel)
  })

  router.post("/api/teams/accounts/:user_public_id/deletion", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const { requested_on } = await readJson(c, AccountDeletionBody)
    const input = new DeletionRequestInput({ requestedOn: requested_on })
    const result = await anonymize().call({ actor: c.var.actor, targetPublicId: account.publicId, dto: input })
    return sendResult(
      c,
      result,
      ({ user, requestedOn }) => ({
        ...({ requestedOn } satisfies AccountDeleted),
        flash: flashOf({ notice: t("teams.account_deletions.create.done", { name: user.displayName }) }),
      }),
      { input },
    )
  })
}

const anonymize = (): AnonymizeUser =>
  new AnonymizeUser({
    users: new UserRepository(),
    sessions: new SessionRepository(),
    secondFactors: secondFactorRepository(),
    pinRecoveries: new PinRecoveryRepository(),
    loginAttempts: new LoginAttemptRepository(),
    invitations: new InvitationRepository(),
    memberships: new MembershipRepository(),
    photos: new ProfilePhotoStore(),
    auditLog: new AuditLogRepository(),
    learningData: new LearningDataEraser(),
    pushData: new PushDataEraser(),
    usageData: new UsageDataEraser(),
    transaction: databaseTransaction,
    policy: new DeleteUserPolicy(),
    clock: systemClock,
    deletionRequests: new DeletionRequestRepository(),
  })
