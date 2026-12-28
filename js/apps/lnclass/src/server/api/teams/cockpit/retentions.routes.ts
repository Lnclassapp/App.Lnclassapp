import { CohortRetention } from "@lnclass/domain/analytics/entities/cohort-retention"
import type { HolidayCalendar } from "@lnclass/domain/analytics/entities/holiday-calendar"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { RetentionReadPort } from "@lnclass/domain/analytics/ports/retention-read-port"
import { type CohortModel, type RetentionsModel, RetentionsQuery } from "#contracts/teams/cockpit/retentions.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { RetentionReadRepository } from "#server/infrastructure/analytics/repositories/retention-read-repository.ts"
import { choose, readFrame, teamOrNotFound } from "./base.ts"

const MAX_SEGMENTS = 6
const { POPULATIONS, SPLITS, STEPS: LAST_STEP } = RetentionReadPort
const STEPS = Array.from({ length: LAST_STEP }, (_, index) => index + 1)

type Segment = [name: string | null, cohorts: readonly CohortRetention[]]
type At = { asOf: SchoolWeek }

export default (router: Router): void => {
  /** Cohortes hebdomadaires d'inscription, élèves ou enseignants, découpées par niveau, source ou établissement. */
  router.get("/api/teams/dashboard/retention", signedIn(), teamOrNotFound, async (c) => {
    const query = readQuery(c, RetentionsQuery)
    const { week: asOf, holidays, model } = await readFrame(query.week)
    const population = choose(query.population, POPULATIONS, "students")
    const split = choose(query.split, SPLITS, "all")
    const bySegment = await new RetentionReadRepository().cohorts({ population, asOf, split })
    const segments = [...bySegment].sort(byRank)
    return c.json<RetentionsModel>({
      ...model,
      population,
      split,
      segments: segments
        .slice(0, MAX_SEGMENTS)
        .map(([name, cohorts]) => ({ name, cohorts: cohorts.map((cohort) => toCohort(cohort, { asOf, holidays })) })),
      hiddenSegments: Math.max(segments.length - MAX_SEGMENTS, 0),
      curve: lastCurve(CohortRetention.combine([...bySegment.values()].flat()), { asOf }),
    })
  })
}

const sizeOf = ([, cohorts]: Segment): number => cohorts.reduce((sum, cohort) => sum + cohort.size, 0)
/** Le plus nombreux d'abord ; « non renseigné » toujours en dernier. */
const byRank = (a: Segment, b: Segment): number => Number(a[0] === null) - Number(b[0] === null) || sizeOf(b) - sizeOf(a)

const toCohort = (cohort: CohortRetention, { asOf, holidays }: At & { holidays: HolidayCalendar }): CohortModel => ({
  monday: cohort.monday,
  size: cohort.size,
  cells: STEPS.map((step) => {
    if (!cohort.isReached(step, { asOf })) return null
    return holidays.isHolidayWeek(cohort.weekAt(step)) ? "holiday" : cohort.rate(step, { asOf })
  }),
})

function lastCurve(cohorts: readonly CohortRetention[], { asOf }: At): RetentionsModel["curve"] {
  const cohort = cohorts.findLast((one) => one.isComplete(LAST_STEP, { asOf }))
  return cohort ? { monday: cohort.monday, rates: STEPS.flatMap((step) => cohort.rate(step, { asOf }) ?? []) } : null
}
