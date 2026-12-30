import { sql } from "@lnclass/db"
import { Definitions } from "@lnclass/domain/analytics/entities/definitions"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { RetentionReadPort, type RetentionSplit } from "@lnclass/domain/analytics/ports/retention-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { type Population, Sql } from "./sql.ts"

const { COHORTS, STEPS } = RetentionReadPort
const WEEK = sql.lit(Definitions.DAYS_PER_WEEK)

export type RetentionCohortRow = {
  cohort: CalendarDate
  segment: string | null
  size: number
  /** Semaine suivante (1 à 6) → actifs ; une semaine sans actif est absente. */
  steps: Map<number, number>
}

const SOURCE = sql`(SELECT NULLIF(e.properties->>'source', '') FROM analytics_events e
  WHERE e.user_id = m.user_id AND e.name = 'signup_completed' ORDER BY e.occurred_at, e.id LIMIT 1)`
const SCHOOL = sql`(SELECT s.name FROM schools s WHERE s.id = m.school_id)`
const STUDENT_LEVEL = sql`(SELECT l.name FROM classrooms c JOIN levels l ON l.id = c.level_id WHERE c.id = m.classroom_id)`
const TEACHER_LEVEL = sql`(SELECT l.name FROM teacher_classrooms tc JOIN classrooms c ON c.id = tc.classroom_id
  JOIN levels l ON l.id = c.level_id WHERE tc.teacher_id = m.user_id ORDER BY l.position LIMIT 1)`

/** Rétention par cohorte hebdomadaire d'inscription : une seule requête, les tailles et les actifs sortent ensemble. */
export class WeeklyRetentionQuery {
  async cohorts(input: { population: Population; asOf: SchoolWeek; split?: RetentionSplit }): Promise<RetentionCohortRow[]> {
    const { population, asOf, split = "all" } = input
    const segment = segmentSql(population, split)
    const role = Sql.roleFor(population)
    const members = membersSql(population, asOf.shift(1 - COHORTS).monday, asOf.sunday)
    type Row = { cohort: CalendarDate; segment: string | null; step: number | null; size: number | null; active: number | null }
    const rows = await Sql.rows(sql<Row>`
      WITH m AS (${members}),
      seg AS (SELECT m.user_id, date_trunc('week', m.d)::date AS cohort, ${segment} AS segment FROM m),
      sizes AS (SELECT cohort, segment, COUNT(*) AS size FROM seg GROUP BY 1, 2),
      actives AS (
        SELECT s.cohort, s.segment, ((w.week_start - s.cohort) / ${WEEK}) AS step, COUNT(DISTINCT s.user_id) AS active
        FROM seg s JOIN analytics_weekly_actives w ON w.user_id = s.user_id AND w.role = ${role}
          AND w.week_start BETWEEN s.cohort + ${WEEK} AND LEAST(s.cohort + ${sql.lit(STEPS)} * ${WEEK}, ${Sql.day(asOf.monday)})
        GROUP BY 1, 2, 3
      )
      SELECT cohort, segment, NULL::integer AS step, size, NULL::bigint AS active FROM sizes
      UNION ALL SELECT cohort, segment, step, NULL, active FROM actives
      ORDER BY 1, 2, 3 NULLS FIRST`)

    // Triées par cohorte et segment, la taille d'abord : les semaines suivent leur ligne de taille.
    const cohorts: RetentionCohortRow[] = []
    for (const { cohort, segment: name, step, size, active } of rows) {
      if (step === null) cohorts.push({ cohort, segment: name, size: size ?? 0, steps: new Map() })
      else cohorts.at(-1)?.steps.set(step, active ?? 0)
    }
    return cohorts
  }
}

function segmentSql(population: Population, split: RetentionSplit): RawBuilder<unknown> {
  switch (split) {
    case "all":
      return sql`NULL::text`
    case "school":
      return SCHOOL
    case "source":
      return SOURCE
    case "level":
      return population === "students" ? STUDENT_LEVEL : TEACHER_LEVEL
    default:
      throw new Error(`découpe inconnue : ${String(split)}`)
  }
}

const membersSql = (population: Population, from: CalendarDate, to: CalendarDate): RawBuilder<unknown> =>
  population === "students"
    ? sql`SELECT user_id, school_id, classroom_id, signed_up_on AS d FROM analytics_student_facts
          WHERE signed_up_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}`
    : sql`SELECT DISTINCT ON (user_id) user_id, school_id, classroom_id, occurred_on AS d FROM analytics_events
          WHERE name = 'signup_completed' AND role = 'teacher' AND user_id IS NOT NULL AND occurred_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}
          ORDER BY user_id, occurred_at, id`
