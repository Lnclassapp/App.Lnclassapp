import { databaseTransaction } from "@lnclass/db"
import { VouchPolicy } from "@lnclass/domain/school/policies/vouch-policy"
import { VouchForTeacher } from "@lnclass/domain/school/use-cases/vouch-for-teacher"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { ReferralRepository } from "#server/infrastructure/identity/repositories/referral-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

/** « Je confirme » : un collègue en attente est rattaché ; sans redirection, l'accueil se relit et sa ligne disparaît. */
export default (router: Router): void => {
  router.post("/api/teachers/join-requests/:public_id/vouch", roles("teacher"), async (c) => {
    const result = await new VouchForTeacher({
      joinRequests: new JoinRequestRepository(),
      schools: new SchoolRepository(),
      referrals: new ReferralRepository(),
      auditLog: new AuditLogRepository(),
      policy: new VouchPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
      teacherMaterials: new TeacherMaterialRepository(),
      eventLog: new EventLogRepository(),
    }).call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    if (!result.ok && result.code === "conflict")
      return c.json({ flash: { kind: "warning", message: t("school.join_request_vouches.create.already_decided") } }, 422)
    return sendResult(c, result, ({ teacherName: name }) => ({
      flash: flashOf({ notice: t("school.join_request_vouches.create.done", { name }) }),
    }))
  })
}
