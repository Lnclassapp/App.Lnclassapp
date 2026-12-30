import { databaseTransaction } from "@lnclass/db"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { RegenerateCodesInBulkPolicy } from "@lnclass/domain/school/policies/regenerate-codes-in-bulk-policy"
import { RegenerateSchoolCodes } from "@lnclass/domain/school/use-cases/regenerate-school-codes"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { defineJob } from "../runner.ts"
import { logFailure, type ReportPayload } from "../shared/import.ts"

const name = "school/regenerate_school_codes"

/** Les codes d'établissement d'une sélection, tous changés (ADR-0096). Une tâche tuée libère le genre avec la limite de son rapport. */
export default defineJob<ReportPayload>({
  name,
  exclusive: true,
  expireInSeconds: StartImport.STALE_AFTER,
  async perform({ reportId }) {
    const regeneration = new RegenerateSchoolCodes({
      schools: new SchoolRepository(),
      reports: new ImportReportRepository(),
      users: new UserRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new RegenerateCodesInBulkPolicy(),
      clock: systemClock,
      logger: log,
    })
    return logFailure(await regeneration.call({ reportId }), { job: name, reportId })
  },
})
