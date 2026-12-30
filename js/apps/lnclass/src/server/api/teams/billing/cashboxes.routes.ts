import type { CashboxModel, CashboxWeekModel } from "#contracts/teams/billing/cashboxes.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { CashboxQuery, type CashboxWeek } from "#server/infrastructure/billing/queries/cashbox-query.ts"

const toWeek = ({ week, ...totals }: CashboxWeek): CashboxWeekModel => ({ startsOn: week.startsOn, endsOn: week.endsOn, ...totals })

export default (router: Router): void => {
  router.get("/api/teams/caisse", team(), async (c) => {
    const { relays, lastWeek, pastWeeks, currentWeekActivations, schools } = await new CashboxQuery().call({ at: new Date() })
    return c.json<CashboxModel>({
      relays: relays.map(({ id: _, ...line }) => line),
      lastWeek: toWeek(lastWeek),
      pastWeeks: pastWeeks.map(toWeek),
      currentWeekActivations,
      schools: schools.map(({ id: _, ...line }) => line),
    })
  })
}
