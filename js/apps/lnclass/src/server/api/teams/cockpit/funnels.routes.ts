import { FUNNEL_POPULATIONS, type FunnelsModel, FunnelsQuery } from "#contracts/teams/cockpit/funnels.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { AarrrReadRepository } from "#server/infrastructure/analytics/repositories/aarrr-read-repository.ts"
import { TeacherFunnelReadRepository } from "#server/infrastructure/analytics/repositories/teacher-funnel-read-repository.ts"
import { choose, readFrame, teamOrNotFound } from "./base.ts"

const COHORT_WEEKS = 4

export default (router: Router): void => {
  /** Enseignants (défaut) ou élèves, sur les 4 semaines closes qui finissent à la semaine choisie. */
  router.get("/api/teams/dashboard/funnel", signedIn(), teamOrNotFound, async (c) => {
    const query = readQuery(c, FunnelsQuery)
    const { week, model } = await readFrame(query.week)
    const period = { from: week.shift(1 - COHORT_WEEKS).monday, to: week.sunday }
    if (choose(query.population, FUNNEL_POPULATIONS, "teachers") === "teachers") {
      const funnel = await new TeacherFunnelReadRepository().funnel({ week })
      return c.json<FunnelsModel>({ ...model, ...period, population: "teachers", funnel })
    }
    const steps = (await new AarrrReadRepository().funnel(period)).map(({ step, count }) => ({ step, count }))
    return c.json<FunnelsModel>({ ...model, ...period, population: "students", steps })
  })
}
