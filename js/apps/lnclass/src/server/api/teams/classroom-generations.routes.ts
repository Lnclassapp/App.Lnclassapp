import { StartClassroomGeneration } from "@lnclass/domain/classroom/use-cases/start-classroom-generation"
import { ManageSchoolPolicy } from "@lnclass/domain/school/policies/manage-school-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { ImportQueue } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { reportPath, toRunningReport } from "./running-report.ts"

const TEXTS = "teams.classroom_generations.create"

export default (router: Router): void => {
  router.post("/api/teams/schools/classroom-generations", team(), async (c) => {
    const start = new StartClassroomGeneration({
      reports: new ImportReportRepository(),
      queue: new ImportQueue(),
      policy: new ManageSchoolPolicy(),
      clock: systemClock,
    })
    const result = await start.call({ actor: c.var.actor })
    if (!result.ok && result.code === "conflict")
      return toRunningReport(c, StartClassroomGeneration.KIND, {
        title: `${TEXTS}.already_running_title`,
        message: `${TEXTS}.already_running`,
      })
    if (!result.ok && result.code === "unavailable")
      return redirectTo(c, "/teams/imports", { alert: t("teams.imports.create.unavailable") })
    return sendResult(c, result, ({ publicId }) => redirectTo(c, reportPath(publicId), { notice: t(`${TEXTS}.started`) }))
  })
}
