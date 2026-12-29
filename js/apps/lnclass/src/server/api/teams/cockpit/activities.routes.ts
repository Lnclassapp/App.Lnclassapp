import { ActivityCohort } from "@lnclass/domain/analytics/entities/activity-cohort"
import { ActivityPeriod } from "@lnclass/domain/analytics/entities/activity-period"
import { type ActivityRole, ActivityRules } from "@lnclass/domain/analytics/entities/activity-rules"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { BuildActivity } from "@lnclass/domain/analytics/use-cases/build-activity"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Result } from "@lnclass/domain/shared/result"
import { ACTIVITY_QUERY_KEYS, type ActivityModel, ActivityQuery } from "#contracts/teams/cockpit/activities.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { ActivityReadRepository } from "#server/infrastructure/analytics/repositories/activity-read-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { choose, guarded, teamOrNotFound } from "./base.ts"

const SCREEN = "cockpit_activity"
const ROLES = ["all", ...ActivityRules.ROLES] as const satisfies readonly (ActivityRole | "all")[]
const { POPULATIONS } = BuildActivity

export default (router: Router): void => {
  router.get("/api/teams/dashboard/activity", signedIn(), teamOrNotFound, async (c) => {
    const params = readQuery(c, ActivityQuery)
    const { actor } = c.var
    const now = new Date()
    const today = toCalendarDate(now)
    const role = choose(params.role, ROLES, "all")
    const activity = new BuildActivity({ activity: new ActivityReadRepository(), policy: new ReadCockpitPolicy() })
    const blocks = new Blocks()

    const found = await blocks.read("frame", () => activity.frame({ actor, today, schoolPublicId: params.school ?? null }))
    const schoolId = found?.schoolId ?? null
    const rolledThrough = found?.rolledThrough ?? null
    const period = ActivityPeriod.fromParams({
      period: params.period,
      from: params.from,
      to: params.to,
      today,
      firstDay: found?.firstDay ?? null,
    })
    const cohort = ActivityCohort.fromParams({ from: params.cohort_from, to: params.cohort_to, today, rolledThrough })
    const population = choose(params.population, POPULATIONS, POPULATIONS[0])

    // Sans repères, l'établissement demandé n'est pas connu : aucun autre bloc ne se lit, jamais un chiffre « tous établissements ».
    const day = found && (await blocks.read("today", () => activity.today({ actor, now, role, schoolId })))
    const actives = found && (await blocks.read("period", () => activity.period({ actor, period, today, role, schoolId })))
    const retention =
      found && (await blocks.read("retention", () => activity.retention({ actor, population, cohort, schoolId, rolledThrough })))
    if (blocks.isForbidden) return notFound(c)

    const model: ActivityModel = {
      askedWeek: params.week ?? null,
      now: now.toISOString(),
      query: Object.fromEntries(ACTIVITY_QUERY_KEYS.flatMap((key) => (params[key] === undefined ? [] : [[key, params[key]]]))),
      role,
      allDays: params.all_days === "1",
      period: { preset: period.preset, from: period.from, to: period.to, clampedFrom: period.clampedFrom },
      cohort: { from: cohort.from, to: cohort.to },
      failed: blocks.hasFailed,
      frame: found && {
        firstDay: found.firstDay,
        rolledThrough,
        schools: found.schools.map(({ publicId, name }) => ({ publicId, name })),
        school: schoolId === null ? null : (params.school ?? null),
      },
      today: day,
      actives,
      retention: retention && { population: retention.population, size: retention.size, rates: [...retention.rates.values()] },
    }
    return blocks.hasFailed ? c.json<ActivityModel, 500>(model, 500) : c.json<ActivityModel>(model)
  })
}

/** Lit un bloc à la fois ; retient si l'un d'eux est refusé (404) ou en échec (500, signalé). */
class Blocks {
  isForbidden = false
  hasFailed = false

  async read<T>(block: string, call: () => Promise<Result<T>>): Promise<T | null> {
    const result = await guarded(SCREEN, call, block)
    if (result?.ok) return result.value
    if (result?.code === "forbidden") this.isForbidden = true
    else this.hasFailed = true
    if (result && result.code !== "forbidden")
      errorReporter.report(new Error(`${SCREEN}: ${result.code}`), { handled: true, context: { screen: SCREEN, block } })
    return null
  }
}
