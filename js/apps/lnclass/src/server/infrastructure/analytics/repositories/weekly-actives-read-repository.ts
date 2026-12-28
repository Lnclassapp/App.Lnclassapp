import { db } from "@lnclass/db"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { WeeklyActivesReadPort } from "@lnclass/domain/analytics/ports/weekly-actives-read-port"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"

type Role = "student" | "teacher"
type OneWeek = { week: SchoolWeek; schoolId?: number | null }

/** Lit l'agrégat hebdomadaire des actifs, jamais le journal : un utilisateur actif dans plusieurs classes compte une fois. */
export class WeeklyActivesReadRepository implements WeeklyActivesReadPort {
  learners(input: OneWeek): Promise<number> {
    return count("student", input)
  }

  teachers(input: OneWeek): Promise<number> {
    return count("teacher", input)
  }

  /** Une clé par semaine demandée, 0 sans actif. */
  async series({ role, weeks }: { role: Role; weeks: readonly SchoolWeek[] }): Promise<Map<CalendarDate, number>> {
    const series = new Map(weeks.map((week) => [week.monday, 0]))
    if (series.size === 0) return series
    const rows = await db()
      .selectFrom("analytics_weekly_actives")
      .where("role", "=", role)
      .where("week_start", "in", [...series.keys()])
      .groupBy("week_start")
      .select(({ fn }) => ["week_start", fn.count<number>("user_id").distinct().as("users")])
      .execute()
    for (const row of rows) series.set(row.week_start, row.users)
    return series
  }

  /** Fin du dernier jour agrégé, donc minuit le lendemain. */
  async rolledUpAt(): Promise<Date | null> {
    const { last } = await db()
      .selectFrom("analytics_daily_counts")
      .select(({ fn }) => fn.max("day").as("last"))
      .executeTakeFirstOrThrow()
    return last === null ? null : startOfDay(addDays(last, 1))
  }
}

async function count(role: Role, { week, schoolId = null }: OneWeek): Promise<number> {
  let scope = db().selectFrom("analytics_weekly_actives").where("role", "=", role).where("week_start", "=", week.monday)
  if (schoolId !== null) scope = scope.where("school_id", "=", schoolId)
  const { users } = await scope.select(({ fn }) => fn.count<number>("user_id").distinct().as("users")).executeTakeFirstOrThrow()
  return users
}
