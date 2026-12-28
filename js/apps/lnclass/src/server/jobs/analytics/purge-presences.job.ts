import { db } from "@lnclass/db"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { log } from "#server/http/log.ts"
import { defineJob } from "#server/jobs/runner.ts"

const RETENTION_DAYS = 90

/** Efface chaque nuit les lignes de temps passé de plus de 90 jours. */
export default defineJob({
  name: "analytics/purge_presences",
  cron: "40 1 * * *",
  async perform() {
    const before = addDays(toCalendarDate(new Date()), -RETENTION_DAYS)
    const { numDeletedRows } = await db().deleteFrom("analytics_daily_presences").where("day", "<", before).executeTakeFirstOrThrow()
    // Zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("presences_purged", { rows: Number(numDeletedRows) })
    return Number(numDeletedRows)
  },
})
