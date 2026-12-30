import { databaseTransaction } from "@lnclass/db"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import { RegenerateSchoolCode } from "@lnclass/domain/school/use-cases/regenerate-school-code"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { done } from "./taxonomy.ts"

/** Un nouveau code d'établissement ; l'ancien ne vaut plus rien. */
export default (router: Router): void => {
  router.on(["PATCH", "PUT"], "/api/teams/schools/:school_public_id/code", team(), async (c) => {
    const regenerate = new RegenerateSchoolCode({
      schools: new SchoolRepository(),
      auditLog: new AuditLogRepository(),
      policy: new ManageSchoolStructurePolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    })
    const result = await regenerate.call({ actor: c.var.actor, publicId: c.req.param("school_public_id") })
    return sendResult(c, result, ({ schoolCode }) => done(c, t("teams.school_codes.update.done", { code: SchoolCode.display(schoolCode) })))
  })
}
