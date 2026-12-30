import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { addDays, type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { log } from "#server/http/log.ts"
import { RollupDailyActives } from "#server/infrastructure/analytics/queries/rollup-daily-actives.ts"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import { RollupWeeklyActives } from "#server/infrastructure/analytics/queries/rollup-weekly-actives.ts"
import { defineJob } from "#server/jobs/runner.ts"

/**
 * Chaque nuit, agrège les événements de la veille par jour, puis les actifs des deux dernières semaines et l'activité quotidienne.
 * Sans jour, rattrape du dernier jour agrégé (rejoué) jusqu'à hier ; avec un jour, ne rejoue que celui-là. Rejouable.
 */
export default defineJob<{ day?: CalendarDate }>({
  name: "analytics/rollup_daily_counts",
  cron: "10 1 * * *",
  async perform({ day }) {
    const days = await roll(new RollupDailyCounts(), day)
    const weeks = await rollWeeks(day)
    const activityDays = await roll(new RollupDailyActives(), day)
    // Zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("analytics_rolled_up", { days: days.length, weeks: weeks.length, activityDays: activityDays.length })
    return days
  },
})

/** Chaque agrégat a son propre rattrapage : l'un peut être en retard sur l'autre. */
async function roll(rollup: RollupDailyCounts | RollupDailyActives, day: CalendarDate | undefined): Promise<CalendarDate[]> {
  const days = day ? [day] : await rollup.daysToRoll({ through: addDays(toCalendarDate(new Date()), -1) })
  for (const each of days) await rollup.call({ day: each })
  return days
}

/** La semaine du jour rejoué, sinon la semaine courante et la précédente : les arrivées tardives de la veille. */
async function rollWeeks(day: CalendarDate | undefined): Promise<SchoolWeek[]> {
  const current = SchoolWeek.containing(day ?? toCalendarDate(new Date()))
  const weeks = day ? [current] : [current.previous, current]
  await new RollupWeeklyActives().call({ weeks })
  return weeks
}
