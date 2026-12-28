import { databaseTransaction } from "@lnclass/db"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { RegenerateClassroomLinks } from "@lnclass/domain/classroom/use-cases/regenerate-classroom-links"
import { RegenerateCodesInBulkPolicy } from "@lnclass/domain/school/policies/regenerate-codes-in-bulk-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { defineJob } from "../runner.ts"
import { logFailure, type ReportPayload } from "../shared/import.ts"

const NAME = "classroom/regenerate_classroom_links"

/** La régénération de masse des liens des classes, une seule à la fois ; le verrou d'une tâche tuée tombe avec la limite d'un rapport. */
export default defineJob<ReportPayload>({
  name: NAME,
  exclusive: true,
  expireInSeconds: StartImport.STALE_AFTER,
  async perform({ reportId }) {
    const regeneration = new RegenerateClassroomLinks({
      classrooms: new ClassroomRepository(),
      reports: new ImportReportRepository(),
      users: new UserRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new RegenerateCodesInBulkPolicy(),
      clock: systemClock,
      logger: log,
    })
    return logFailure(await regeneration.call({ reportId }), { job: NAME, reportId })
  },
})
