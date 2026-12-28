import { databaseTransaction } from "@lnclass/db"
import { SchoolStaffInvitationInput } from "@lnclass/domain/identity/dtos/school-staff-invitation-input"
import { InviteSchoolStaffPolicy } from "@lnclass/domain/identity/policies/invite-school-staff-policy"
import { InviteSchoolStaff } from "@lnclass/domain/identity/use-cases/invite-school-staff"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type NewStaffInvitationModel, StaffInvitationBody, type StaffInvitationCreated } from "#contracts/teams/staff-invitations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { flashOf, forbidden, notFound, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"

const PATH = "/api/teams/schools/:school_public_id/staff-invitations"

/** Inviter la direction. La règle avant l'établissement : un membre refusé reçoit 403, que l'établissement existe ou non. */
export default (router: Router): void => {
  const policy = new InviteSchoolStaffPolicy()

  router.get(`${PATH}/new`, team(), async (c) => {
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const school = await new SchoolsQuery().find({ publicId: c.req.param("school_public_id") })
    if (!school) return notFound(c)
    const { publicId: schoolPublicId, name: schoolName, schoolType } = school
    return c.json({ schoolPublicId, schoolName, schoolType } satisfies NewStaffInvitationModel)
  })

  router.post(PATH, team(), secret(), async (c) => {
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const school = await new SchoolsQuery().find({ publicId: c.req.param("school_public_id") })
    if (!school) return notFound(c)
    const { contact = null, position = null } = await readJson(c, StaffInvitationBody)
    const input = new SchoolStaffInvitationInput({ contact, position, schoolPublicId: school.publicId })
    const useCase = new InviteSchoolStaff({
      invitations: new InvitationRepository(),
      users: new UserRepository(),
      schools: new SchoolRepository(),
      staffs: new StaffRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy,
      digestKey: secretDigestKey(),
      clock: systemClock,
    })
    const result = await useCase.call({ actor: c.var.actor, dto: input })
    return sendResult(
      c,
      result,
      ({ invitation, token }) => {
        const pairs = invitation.contact?.match(/\d{2}/g) ?? []
        const created = { url: `${baseUrl(c)}/invitations/${token}`, contact: pairs.join(" "), schoolName: school.name }
        return {
          flash: flashOf({ notice: t("teams.staff_invitations.create.created") }),
          created,
        } satisfies StaffInvitationCreated & { flash: unknown }
      },
      { input },
    )
  })
}
