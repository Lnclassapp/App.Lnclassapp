import { databaseTransaction } from "@lnclass/db"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { GenerateMissingClassrooms } from "@lnclass/domain/classroom/use-cases/generate-missing-classrooms"
import { ManageSchoolPolicy } from "@lnclass/domain/school/policies/manage-school-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { defineJob } from "../runner.ts"
import { logFailure, type ReportPayload } from "../shared/import.ts"

const name = "classroom/generate_missing_classrooms"

/** Les classes du barème, pour chaque établissement qui n'en a aucune cette année (ADR-0056). */
export default defineJob<ReportPayload>({
  name,
  exclusive: true,
  expireInSeconds: StartImport.STALE_AFTER,
  async perform({ reportId }) {
    const generation = new GenerateMissingClassrooms({
      reports: new ImportReportRepository(),
      schools: new SchoolRepository(),
      classrooms: new ClassroomRepository(),
      taxonomy: new TaxonomyRepository(),
      classroomPlan: new ClassroomPlanRepository(),
      users: new UserRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new ManageSchoolPolicy(),
      clock: systemClock,
    })
    return logFailure(await generation.call({ reportId }), { job: name, reportId })
  },
})
