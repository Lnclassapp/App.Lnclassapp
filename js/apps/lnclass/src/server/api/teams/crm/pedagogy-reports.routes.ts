import type { Generation } from "@lnclass/domain/crm/entities/generation"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { RequestPedagogyReport } from "@lnclass/domain/crm/use-cases/request-pedagogy-report"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { GenerationOf } from "#contracts/teams/crm/generations.ts"
import type { PedagogyReportModel, PedagogyReportReply } from "#contracts/teams/crm/pedagogy-reports.ts"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { PedagogyReportQuery } from "#server/infrastructure/crm/queries/pedagogy-report-query.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { PEDAGOGY_REPORT } from "#server/jobs/crm/pedagogy-report.job.ts"
import { enqueue } from "#server/jobs/runner.ts"
import { crmOnly, generationLogger, generationModel } from "./base.ts"

export default (router: Router): void => {
  router.post("/api/teams/schools/:school_public_id/pedagogy-reports", team(), crmOnly, async (c) => {
    const generations = new GenerationRepository()
    const result = await new RequestPedagogyReport({
      generations,
      inputs: new PedagogyReportQuery(),
      policy: new ManageCrmPolicy(),
      logger: generationLogger,
      enqueue: (publicId) => enqueue(PEDAGOGY_REPORT, { publicId }),
    }).call({ actor: c.var.actor, schoolPublicId: c.req.param("school_public_id") })
    if (!result.ok) {
      if (result.code === "not_found") return notFound(c)
      return result.code === "conflict"
        ? c.json({ errors: { base: [t("teams.crm.pedagogy_reports.refused.busy")] } }, 409)
        : c.json({ errors: { base: [t("teams.crm.pedagogy_reports.refused.unavailable")] } }, 503)
    }
    const { generation } = result.value
    if (generation === null) return c.json({ noActivity: true } satisfies PedagogyReportReply)
    // Relue après la demande : un travail déjà exécuté est montré fini, pas en attente.
    const current = (await generations.findByPublicId({ publicId: generation.publicId ?? "" })) ?? generation
    const model = await synthesisModel(current)
    if (!model) return notFound(c)
    return c.json({ redirect: `/teams/pedagogy-reports/${model.publicId}`, generation: model } satisfies PedagogyReportReply)
  })

  router.get("/api/teams/pedagogy-reports/:public_id", team(), crmOnly, async (c) => {
    const generation = await new GenerationRepository().findByPublicId({ publicId: c.req.param("public_id") })
    const model = generation && (await synthesisModel(generation))
    if (!model) return notFound(c)
    const report = await new PedagogyReportQuery().call({ schoolId: generation.schoolId })
    const schoolPublicId = (await new SchoolRepository().findById({ id: generation.schoolId }))?.publicId
    const school = schoolPublicId === undefined ? null : await new SchoolsQuery().find({ publicId: schoolPublicId })
    if (!report || !school) return notFound(c)
    const { activeStudentsCount, assignmentsCount, submissionRate, averagePercent, subjects, gaps } = report
    return c.json({
      schoolPublicId: school.publicId,
      schoolName: school.name,
      drenaName: school.drenaName,
      preparedOn: toCalendarDate(generation.createdAt ?? systemClock.now()),
      generation: model,
      report: report.isActivity
        ? { figures: { activeStudentsCount, assignmentsCount, submissionRate, averagePercent }, subjects, gaps }
        : null,
    } satisfies PedagogyReportModel)
  })
}

/** null pour une génération d'un autre type. */
async function synthesisModel(generation: Generation): Promise<GenerationOf<"pedagogy_report"> | null> {
  const model = await generationModel(generation)
  return model.kind === RequestPedagogyReport.KIND ? model : null
}
