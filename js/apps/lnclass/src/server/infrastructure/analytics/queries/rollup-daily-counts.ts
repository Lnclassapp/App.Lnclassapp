import { db, sql, transaction } from "@lnclass/db"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { Sql } from "./sql.ts"
import { StudentFacts } from "./student-facts.ts"

/** Tous les jours de `first` à `through`, bornes incluses ; vide sans premier jour ou s'il est après `through`. */
export function daysBetweenIncluded(first: CalendarDate | null, through: CalendarDate): CalendarDate[] {
  const days: CalendarDate[] = []
  if (first !== null) for (let day = first; day <= through; day = addDays(day, 1)) days.push(day)
  return days
}

export async function lastRolledDay(table: "analytics_daily_counts" | "analytics_daily_actives"): Promise<CalendarDate | null> {
  const row = await db()
    .selectFrom(table)
    .select(({ fn }) => fn.max<CalendarDate | null>("day").as("day"))
    .executeTakeFirst()
  return row?.day ?? null
}

/** Du dernier jour déjà agrégé (rejoué : arrivées tardives) ou du premier événement du journal, jusqu'à `through` inclus. */
export async function daysToRoll(
  table: "analytics_daily_counts" | "analytics_daily_actives",
  through: CalendarDate,
): Promise<CalendarDate[]> {
  const last = await lastRolledDay(table)
  if (last !== null) return daysBetweenIncluded(last, through)
  const row = await db()
    .selectFrom("analytics_events")
    .select(({ fn }) => fn.min<CalendarDate | null>("occurred_on").as("day"))
    .executeTakeFirst()
  return daysBetweenIncluded(row?.day ?? null, through)
}

/** Agrège un jour d'Abidjan du journal dans analytics_daily_counts et analytics_student_facts ; rejouable. */
export class RollupDailyCounts {
  /** Les lignes du jour sont remplacées ; les élèves qui ont un événement ce jour-là sont recalculés jusqu'au dernier jour agrégé. Rend les lignes écrites. */
  call({ day }: { day: CalendarDate }): Promise<number> {
    return transaction(async () => {
      const last = await lastRolledDay("analytics_daily_counts")
      const through = last !== null && last > day ? last : day
      await db().deleteFrom("analytics_daily_counts").where("day", "=", day).execute()
      const { numAffectedRows } = await sql`
        INSERT INTO analytics_daily_counts (day, name, role, school_id, classroom_id, source, events, users)
        SELECT ${Sql.day(day)}, name, role, school_id, classroom_id, LEFT(properties->>'source', 24), COUNT(*), COUNT(DISTINCT user_id)
        FROM analytics_events
        WHERE occurred_on = ${Sql.day(day)}
        GROUP BY name, role, school_id, classroom_id, LEFT(properties->>'source', 24)`.execute(db())
      await StudentFacts.upsert({ day, through }).execute(db())
      return Number(numAffectedRows ?? 0)
    })
  }

  daysToRoll({ through }: { through: CalendarDate }): Promise<CalendarDate[]> {
    return daysToRoll("analytics_daily_counts", through)
  }
}
