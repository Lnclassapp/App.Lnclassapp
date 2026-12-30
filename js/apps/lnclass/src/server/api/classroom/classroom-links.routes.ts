import { databaseTransaction } from "@lnclass/db"
import { ManageClassroomMembersPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-members-policy"
import { ChangeClassroomLink } from "@lnclass/domain/classroom/use-cases/change-classroom-link"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"

export default (router: Router): void => {
  // La page qui a demandé le changement (classe, ou direction) se relit : elle porte le nouveau lien.
  router.patch("/api/classrooms/:public_id/link", roles("teacher", "school_admin", "team"), async (c) => {
    const change = new ChangeClassroomLink({
      classrooms: new ClassroomRepository(),
      auditLog: new AuditLogRepository(),
      policy: new ManageClassroomMembersPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    })
    return sendResult(c, await change.call({ actor: c.var.actor, publicId: c.req.param("public_id") }), () => ({
      flash: flashOf({ notice: t("classroom.classrooms.link.changed") }),
    }))
  })
}
