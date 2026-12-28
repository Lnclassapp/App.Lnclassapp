import { db, sql, transaction } from "@lnclass/db"
import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { Sql } from "./sql.ts"

/** Agrège les semaines scolaires du journal dans analytics_weekly_actives (élèves apprenants, enseignants actifs). */
export class RollupWeeklyActives {
  /** Les lignes de ces semaines sont supprimées puis réécrites, en une transaction : rejouable après un changement de règle. Rend les lignes écrites. */
  call({ weeks }: { weeks: readonly SchoolWeek[] }): Promise<number> {
    return transaction(async () => {
      const mondays = weeks.map((week) => week.monday)
      await sql`DELETE FROM analytics_weekly_actives WHERE week_start = ANY(${mondays}::date[])`.execute(db())
      let written = 0
      for (const week of weeks) {
        const { numAffectedRows } = await sql`
          INSERT INTO analytics_weekly_actives (week_start, user_id, role, school_id, classroom_id)
          SELECT DISTINCT ${Sql.day(week.monday)}, user_id, role, school_id, classroom_id
          FROM analytics_events
          WHERE occurred_on BETWEEN ${Sql.day(week.monday)} AND ${Sql.day(week.sunday)} AND user_id IS NOT NULL
            AND ((role = 'student' AND name = ${CockpitRules.LEARNER_EVENT})
                 OR (role = 'teacher' AND name = ANY(${[...CockpitRules.TEACHER_ACTIVITY]})))`.execute(db())
        written += Number(numAffectedRows ?? 0)
      }
      return written
    })
  }

  /** Du lundi de `from` à la semaine de `through`, toutes les semaines. */
  weeksBetween({ from, through }: { from: CalendarDate; through: CalendarDate }): SchoolWeek[] {
    const last = SchoolWeek.containing(through)
    const weeks: SchoolWeek[] = []
    for (let week = SchoolWeek.containing(from); week.monday <= last.monday; week = week.shift(1)) weeks.push(week)
    return weeks
  }
}
