import type { CockpitSummary } from "@lnclass/domain/analytics/entities/cockpit-summary"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { BuildCockpit } from "@lnclass/domain/analytics/use-cases/build-cockpit"
import { CockpitQuery } from "#contracts/teams/cockpit/base.ts"
import { type CockpitSummaryModel, type DashboardModel, LEVERS } from "#contracts/teams/dashboards.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { CockpitReadRepository } from "#server/infrastructure/analytics/repositories/cockpit-read-repository.ts"
import { WeeklyActivesReadRepository } from "#server/infrastructure/analytics/repositories/weekly-actives-read-repository.ts"
import { guarded, readFrame, teamOrNotFound } from "./cockpit/base.ts"

const cockpit = () =>
  new BuildCockpit({
    weeklyActives: new WeeklyActivesReadRepository(),
    cockpit: new CockpitReadRepository(),
    policy: new ReadCockpitPolicy(),
  })

export default (router: Router): void => {
  /** Le Cockpit de la semaine : North Star, leviers, ce qui a bougé, acquisition, revenu. */
  router.get("/api/teams/dashboard", signedIn(), teamOrNotFound, async (c) => {
    const { week, weeks, holidays, model } = await readFrame(readQuery(c, CockpitQuery).week)
    const result = await guarded("cockpit", () => cockpit().call({ actor: c.var.actor, week, weeks, calendar: holidays }))
    if (result === null) return c.json<DashboardModel, 500>({ ...model, failed: true }, 500)
    if (!result.ok) return notFound(c)
    return c.json<DashboardModel>({ ...model, failed: false, summary: toModel(result.value, weeks) })
  })
}

function toModel(summary: CockpitSummary, weeks: readonly SchoolWeek[]): CockpitSummaryModel {
  const { learners, previousLearners, series, goal, growth, levers, movements, sources, cardsActivated } = summary
  const missing = goal.missing(learners)
  return {
    learners,
    previousLearners,
    series: weeks.map((week) => series.get(week.monday) ?? null),
    goal: goal.target === null || missing === null ? null : { target: goal.target, missing },
    growth,
    levers,
    movements: movements.flatMap(({ key, direction, unit, change, points }) => {
      const lever = LEVERS.find((one) => one === key)
      return lever ? [{ key: lever, direction, unit, change, points }] : []
    }),
    sources: [...sources],
    cardsActivated,
  }
}
