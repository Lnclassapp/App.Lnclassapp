import { databaseTransaction } from "@lnclass/db"
import { ClassroomPlanLineInput } from "@lnclass/domain/classroom/dtos/classroom-plan-line-input"
import type { ClassroomPlanLine } from "@lnclass/domain/classroom/entities/default-classroom-plan"
import { ManageClassroomPlanPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-plan-policy"
import { ShowClassroomPlan } from "@lnclass/domain/classroom/use-cases/show-classroom-plan"
import { UpdateClassroomPlanLine } from "@lnclass/domain/classroom/use-cases/update-classroom-plan-line"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  ClassroomPlanLineBody,
  type ClassroomPlanLineModel,
  type ClassroomPlanModel,
  type EditClassroomPlanLineModel,
} from "#contracts/teams/classroom-plans.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomPlanRepository } from "#server/infrastructure/classroom/repositories/classroom-plan-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { done } from "./taxonomy.ts"

const dependencies = () => ({
  classroomPlan: new ClassroomPlanRepository(),
  taxonomy: new TaxonomyRepository(),
  policy: new ManageClassroomPlanPolicy(),
})
const lineModel = (line: ClassroomPlanLine): ClassroomPlanLineModel => ({
  key: line.key,
  name: line.name,
  levelName: line.level.name,
  levelSlug: line.levelSlug,
  seriesName: line.series?.name ?? null,
  seriesSlug: line.seriesSlug,
  unlinked: line.isUnlinked,
  counts: { public: line.counts.public, private: line.counts.private },
})

const pairOf = (c: AppContext) => ({ levelSlug: c.req.param("level_slug") ?? "", seriesSlug: c.req.param("series_slug") ?? null })

async function edit(c: AppContext): Promise<Response> {
  const { levelSlug, seriesSlug } = pairOf(c)
  return sendResult(c, await new ShowClassroomPlan(dependencies()).call({ actor: c.var.actor }), ({ lines }) => {
    // Ni ligne inconnue, ni niveau du second cycle sans série.
    const line = lines.find((one) => one.levelSlug === levelSlug && one.seriesSlug === seriesSlug && !one.isUnlinked)
    if (line === undefined) return notFound(c)
    const { publicCount, privateCount } = ClassroomPlanLineInput.fromCounts(line.counts)
    const values = { public_count: publicCount, private_count: privateCount }
    return { name: line.name, levelSlug, seriesSlug, values } satisfies EditClassroomPlanLineModel
  })
}

async function update(c: AppContext): Promise<Response> {
  const { public_count = null, private_count = null } = await readJson(c, ClassroomPlanLineBody)
  const dto = new ClassroomPlanLineInput({ publicCount: public_count, privateCount: private_count })
  const useCase = new UpdateClassroomPlanLine({
    ...dependencies(),
    auditLog: new AuditLogRepository(),
    transaction: databaseTransaction,
    clock: systemClock,
  })
  const result = await useCase.call({ actor: c.var.actor, ...pairOf(c), dto })
  return sendResult(c, result, ({ name }) => done(c, t("teams.classroom_plans.update.updated", { name })), { input: dto })
}

export default (router: Router): void => {
  router.get("/api/teams/classroom-plan", team(), async (c) =>
    sendResult(
      c,
      await new ShowClassroomPlan(dependencies()).call({ actor: c.var.actor }),
      ({ lines, totals, undefinedCount }) => ({ lines: lines.map(lineModel), totals, undefinedCount }) satisfies ClassroomPlanModel,
    ),
  )
  // La série est facultative : un niveau du premier cycle n'en a pas.
  router.get("/api/teams/classroom-plan/:level_slug/edit", team(), edit)
  router.get("/api/teams/classroom-plan/:level_slug/:series_slug/edit", team(), edit)
  router.patch("/api/teams/classroom-plan/:level_slug", team(), update)
  router.patch("/api/teams/classroom-plan/:level_slug/:series_slug", team(), update)
}
