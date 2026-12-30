import { addDays } from "@lnclass/domain/shared/calendar-date"
import { type ContentsModel, ContentsQuery } from "#contracts/teams/cockpit/contents.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router, RoutesFile } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { ContentStatsReadRepository } from "#server/infrastructure/analytics/repositories/content-stats-read-repository.ts"
import { readFrame, teamOrNotFound } from "./base.ts"

const PAGE_SIZE = 3
/** Plafond de « Voir plus » : la page reste légère. */
const MAX_ROWS = 200
const PERIOD_DAYS = 30

export const contentsRoutes =
  ({ maxRows = MAX_ROWS } = {}): RoutesFile =>
  (router: Router) => {
    router.get("/api/teams/dashboard/contents", signedIn(), teamOrNotFound, async (c) => {
      const query = readQuery(c, ContentsQuery)
      const { week, model } = await readFrame(query.week)
      // 30 jours qui finissent le dimanche de la semaine choisie ; les précédents les touchent, sans les recouvrir.
      const to = week.sunday
      const from = addDays(to, 1 - PERIOD_DAYS)
      const stats = new ContentStatsReadRepository()
      const totals = await stats.totals({ from, to })
      const { abandonmentRate } = await stats.totals({ from: addDays(from, -PERIOD_DAYS), to: addDays(from, -1) })
      const isExpanded = query.more === "1"
      const { rows, total } = await stats.weakExercises({ from, to, limit: isExpanded ? maxRows : PAGE_SIZE })
      return c.json<ContentsModel>({
        ...model,
        from,
        to,
        totals,
        previousAbandonmentRate: abandonmentRate,
        rows,
        remaining: isExpanded ? 0 : total - rows.length,
        cappedTotal: isExpanded && total > maxRows ? total : null,
        coverage: await stats.coverage({ from, to }),
        labels: await stats.labels(),
      })
    })
  }

export default contentsRoutes()
