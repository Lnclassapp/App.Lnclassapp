import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import type { Overview } from "@lnclass/domain/health/entities/overview"
import { ReadOverview } from "@lnclass/domain/health/use-cases/read-overview"
import { CockpitQuery } from "#contracts/teams/cockpit/base.ts"
import type { HealthModel, HealthOverviewModel } from "#contracts/teams/health/overviews.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { OverviewReadRepository } from "#server/infrastructure/health/repositories/overview-read-repository.ts"
import { guarded, teamOrNotFound } from "../cockpit/base.ts"

export default (router: Router): void => {
  router.get("/api/teams/dashboard/health", signedIn(), teamOrNotFound, async (c) => {
    const askedWeek = readQuery(c, CockpitQuery).week ?? null
    const overview = new ReadOverview({ overview: new OverviewReadRepository(), policy: new ReadCockpitPolicy() })
    const result = await guarded("health_overview", () => overview.call({ actor: c.var.actor }))
    if (result === null) return c.json<HealthOverviewModel, 500>({ askedWeek, failed: true }, 500)
    if (!result.ok) return notFound(c)
    return c.json<HealthOverviewModel>({ askedWeek, failed: false, ...toModel(result.value) })
  })
}

const toModel = (overview: Overview): HealthModel => ({
  firstSampleAt: overview.firstSampleAt?.toISOString() ?? null,
  isMeasured: overview.isMeasured,
  withinBudgetPercent: overview.withinBudgetPercent,
  withinBudgetCount: overview.withinBudgetCount,
  countedScreens: overview.countedScreens.length,
  serverErrorPercent: overview.serverErrorPercent,
  serverErrors: overview.serverErrors,
  failedJobsTotal: overview.failedJobsTotal,
  pushDeliveredPercent: overview.pushDeliveredPercent,
  pushFailed: overview.pushFailed,
  pushAttempted: overview.pushAttempted,
  nightlyStatus: overview.nightlyStatus,
  nightlyLateDays: overview.nightlyLateDays,
  slowest: overview.slowest.map(({ key, requests, p95, shareUnderBudget, isWithinBudget }) => ({
    key,
    requests,
    p95,
    shareUnderBudget,
    isWithinBudget,
  })),
  toTreat: overview.toTreat,
})
