import { db, sql, transaction } from "@lnclass/db"
import { ActivityRules as Rules } from "@lnclass/domain/analytics/entities/activity-rules"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { daysToRoll, lastRolledDay } from "./rollup-daily-counts.ts"
import { Sql } from "./sql.ts"
import { StudentFacts } from "./student-facts.ts"

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const STUDENT_EVENTS = [...Rules.STUDENT_EVENTS]
const TEACHER_EVENTS = [...Rules.TEACHER_EVENTS]

/** Agrège un jour d'Abidjan du journal dans analytics_daily_actives (DAU, WAU, MAU, séries horaires) et analytics_teacher_facts ; rejouable. */
export class RollupDailyActives {
  /** Les lignes du jour sont remplacées ; les enseignants qui ont un fait ce jour-là sont recalculés. Rend les lignes écrites. */
  call({ day }: { day: CalendarDate }): Promise<number> {
    return transaction(async () => {
      const last = await lastRolledDay("analytics_daily_actives")
      const through = last !== null && last > day ? last : day
      await db().deleteFrom("analytics_daily_actives").where("day", "=", day).execute()
      const { numAffectedRows } = await insert(day).execute(db())
      await teacherFacts(day, through).execute(db())
      return Number(numAffectedRows ?? 0)
    })
  }

  daysToRoll({ through }: { through: CalendarDate }): Promise<CalendarDate[]> {
    return daysToRoll("analytics_daily_actives", through)
  }
}

function insert(day: CalendarDate): RawBuilder<unknown> {
  const today = Sql.day(day)
  const active = sql`((role = 'student' AND name = ANY(${STUDENT_EVENTS})) OR (role = 'teacher' AND name = ANY(${TEACHER_EVENTS})) OR role = 'school_admin')`
  // Cumul jusqu'à la fin de l'heure h (0 = fin de 0 h 59).
  const hourly = (count: RawBuilder<unknown>, condition: RawBuilder<unknown>) => {
    const cells = HOURS.map(
      (hour) =>
        sql`${count} FILTER (WHERE today AND ${condition} AND occurred_at < ${today} + INTERVAL '${sql.raw(String(hour + 1))} hours')`,
    )
    return sql`ARRAY[${sql.join(cells)}]::integer[]`
  }
  return sql`
    INSERT INTO analytics_daily_actives (day, role, school_id, all_schools, dau, wau, mau, actives_by_hour, signups_by_hour, exercises_by_hour)
    WITH ev AS (
      SELECT user_id, role, school_id, name, occurred_on, occurred_at, occurred_on = ${today} AS today, ${active} AS active
      FROM analytics_events
      WHERE role = ANY(${[...Rules.ROLES]}) AND occurred_on BETWEEN ${Sql.day(addDays(day, 1 - Rules.MONTH_DAYS))} AND ${today}
        AND (${active} OR (occurred_on = ${today} AND (name = 'signup_completed' OR (name = 'exercise_completed' AND role = 'student'))))
    )
    SELECT ${today}, role, school_id, GROUPING(school_id) = 1,
           COUNT(DISTINCT user_id) FILTER (WHERE active AND today)::integer,
           COUNT(DISTINCT user_id) FILTER (WHERE active AND occurred_on >= ${Sql.day(addDays(day, 1 - Rules.WEEK_DAYS))})::integer,
           COUNT(DISTINCT user_id) FILTER (WHERE active)::integer,
           ${hourly(sql`COUNT(DISTINCT user_id)`, sql`active`)},
           ${hourly(sql`COUNT(*)`, sql`name = 'signup_completed'`)},
           ${hourly(sql`COUNT(*)`, sql`name = 'exercise_completed' AND role = 'student'`)}
    FROM ev
    GROUP BY GROUPING SETS ((role, school_id), (role))`
}

/** Le premier signup_completed de rôle teacher fait foi ; jours actifs relatifs de 1 à MAX_OFFSET, jusqu'à `through`. */
function teacherFacts(day: CalendarDate, through: CalendarDate): RawBuilder<unknown> {
  return sql`
    INSERT INTO analytics_teacher_facts (user_id, school_id, signed_up_on, active_offsets)
    SELECT s.user_id, s.school_id, s.occurred_on,
           COALESCE((SELECT array_agg(DISTINCT x.occurred_on - s.occurred_on) FROM analytics_events x
                      WHERE x.user_id = s.user_id AND x.name = ANY(${TEACHER_EVENTS})
                        AND x.occurred_on BETWEEN s.occurred_on + 1
                                              AND LEAST(s.occurred_on + ${sql.lit(StudentFacts.MAX_OFFSET)}, ${Sql.day(through)})), '{}')
    FROM (SELECT DISTINCT ON (user_id) * FROM analytics_events
          WHERE name = 'signup_completed' AND role = 'teacher' AND user_id IS NOT NULL AND occurred_on <= ${Sql.day(through)}
            AND user_id IN (SELECT user_id FROM analytics_events WHERE occurred_on = ${Sql.day(day)} AND user_id IS NOT NULL)
          ORDER BY user_id, occurred_at, id) s
    ON CONFLICT (user_id) DO UPDATE SET school_id = EXCLUDED.school_id, signed_up_on = EXCLUDED.signed_up_on,
                                        active_offsets = EXCLUDED.active_offsets`
}
