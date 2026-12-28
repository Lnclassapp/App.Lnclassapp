import { db, sql } from "@lnclass/db"
import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { Source } from "@lnclass/domain/analytics/entities/source"
import type { CockpitActivation, CockpitInflow, CockpitReadPort, CockpitRetention } from "@lnclass/domain/analytics/ports/cockpit-read-port"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { Sql } from "./sql.ts"

type Weeks = { weeks: readonly SchoolWeek[] }

const WEEK_OF = sql<CalendarDate>`date_trunc('week', signed_up_on)::date`
const ACTIVATED = sql<number>`COUNT(*) FILTER (WHERE activated)`
const RETAINED = sql<number>`
  COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM analytics_weekly_actives wa WHERE wa.user_id = analytics_student_facts.user_id
                                   AND wa.role = 'student' AND wa.week_start = (${WEEK_OF}) + 7))`

/** Leviers du Cockpit, lus dans les agrégats (jamais le journal brut) ; une requête par méthode, une clé par lundi demandé. */
export class CockpitQuery implements CockpitReadPort {
  async activation({ weeks }: Weeks): Promise<Map<CalendarDate, CockpitActivation>> {
    const byWeek = new Map((await signupsByWeek(weeks, ACTIVATED)).map((row) => [row.monday, row]))
    return byMonday(weeks, (monday) => ({ signups: byWeek.get(monday)?.signups ?? 0, activated: byWeek.get(monday)?.extra ?? 0 }))
  }

  /** La cohorte de la semaine T est celle des inscrits de T-1 ; « retenu » : une ligne d'actif élève en T. */
  async retention({ weeks }: Weeks): Promise<Map<CalendarDate, CockpitRetention>> {
    const previous = weeks.map((week) => week.previous)
    const rows = await signupsByWeek(previous, RETAINED)
    const byWeek = new Map(rows.map((row) => [addDays(row.monday, SchoolWeek.DAYS_IN_WEEK), row]))
    return byMonday(weeks, (monday) => ({ cohort: byWeek.get(monday)?.signups ?? 0, retained: byWeek.get(monday)?.extra ?? 0 }))
  }

  async activeClasses({ weeks }: Weeks): Promise<Map<CalendarDate, number>> {
    const { rows } = await sql<{ monday: CalendarDate }>`
      SELECT week_start AS monday FROM analytics_weekly_actives
      WHERE role = 'student' AND week_start = ANY(${weeks.map((week) => week.monday)}::date[]) AND classroom_id IS NOT NULL
      GROUP BY week_start, classroom_id HAVING COUNT(DISTINCT user_id) >= ${CockpitRules.ACTIVE_CLASS_MIN_LEARNERS}`.execute(db())
    return byMonday(weeks, (monday) => rows.filter((row) => row.monday === monday).length)
  }

  async inflow({ week }: { week: SchoolWeek }): Promise<CockpitInflow> {
    const { rows } = await sql<{ name: string; source: string | null; count: number }>`
      SELECT name, source, SUM(events) AS count FROM analytics_daily_counts
      WHERE day BETWEEN ${Sql.day(week.monday)} AND ${Sql.day(week.sunday)} AND name IN ('signup_completed', 'card_activated')
      GROUP BY name, source`.execute(db())
    const sources = rows
      .filter((row) => row.name === "signup_completed")
      .map((row) => ({ source: row.source ?? Source.DIRECT, count: row.count }))
      .sort((a, b) => b.count - a.count || (a.source < b.source ? -1 : 1))
    const cardsActivated = rows.reduce((sum, row) => (row.name === "card_activated" ? sum + row.count : sum), 0)
    return { sources, cardsActivated }
  }
}

const byMonday = <T>(weeks: readonly SchoolWeek[], value: (monday: CalendarDate) => T): Map<CalendarDate, T> =>
  new Map(weeks.map((week) => [week.monday, value(week.monday)]))

/** Par lundi d'inscription : inscrits et `extra`, pour les élèves inscrits du premier lundi au dernier dimanche de `weeks`. */
async function signupsByWeek(weeks: readonly SchoolWeek[], extra: RawBuilder<number>) {
  const first = weeks[0]
  const last = weeks.at(-1)
  if (!first || !last) throw new Error("au moins une semaine est attendue")
  const { rows } = await sql<{ monday: CalendarDate; signups: number; extra: number }>`
    SELECT ${WEEK_OF} AS monday, COUNT(*) AS signups, ${extra} AS extra FROM analytics_student_facts
    WHERE signed_up_on BETWEEN ${Sql.day(first.monday)} AND ${Sql.day(last.sunday)} GROUP BY ${WEEK_OF}`.execute(db())
  return rows
}
