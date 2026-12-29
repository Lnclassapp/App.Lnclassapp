import type { HomeFollowUpsModel } from "#contracts/teams/crm/home-follow-ups.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { FollowUpSignalsQuery } from "#server/infrastructure/crm/queries/follow-up-signals-query.ts"
import { crmOnly } from "./base.ts"

const SHOWN = 3

export default (router: Router): void => {
  router.get("/api/teams/home-follow-ups", team(), crmOnly, async (c) => {
    const { rows, totalCount } = await new FollowUpSignalsQuery().mine({ userId: c.var.actor.userId })
    const shown = rows.slice(0, SHOWN).flatMap(({ schoolName, reasons }) => reasons.slice(0, 1).map((reason) => ({ schoolName, reason })))
    return c.json({ count: totalCount, rows: shown } satisfies HomeFollowUpsModel)
  })
}
