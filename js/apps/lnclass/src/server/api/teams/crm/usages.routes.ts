import { daysBetween, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { UsageModel } from "#contracts/teams/crm/usages.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { crmOnly } from "./base.ts"
import { findSchool, usageOf } from "./school.ts"

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/usage", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const { accountsCount, activeStudentsCount, lastActivityOn } = await usageOf(school.id)
    return c.json({
      accountsCount,
      activeStudentsCount,
      daysSinceActivity: lastActivityOn === null ? null : daysBetween(lastActivityOn, toCalendarDate(systemClock.now())),
    } satisfies UsageModel)
  })
}
