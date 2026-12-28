import { db, sql } from "@lnclass/db"
import { ActivityRules } from "@lnclass/domain/analytics/entities/activity-rules"
import type {
  ActivityReadPort,
  CohortReturns,
  DayActives,
  DayCounts,
  SchoolOption,
} from "@lnclass/domain/analytics/ports/activity-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

type Role = (typeof ActivityRules.ROLES)[number]
type Population = "students" | "teachers"
type HourRow = {
  role: string
  all_schools: boolean
  school_id: number | null
  actives: number | null
  signups: number | null
  exercises: number | null
}

const SCHOOL_PUBLIC_ID = /^[\w-]{1,14}$/
const HOURS = 24
const COHORT_TABLES = { students: "analytics_student_facts", teachers: "analytics_teacher_facts" } as const
const OFFSETS = Array.from({ length: 30 }, (_, index) => index + 1)

/** L'onglet « Activité » : le jour courant se lit dans le journal, les jours clos dans les agrégats. */
export class ActivityReadRepository implements ActivityReadPort {
  /** Un seul passage sur le journal du jour : comptes distincts par rôle, inscriptions et exercices terminés. */
  async todayCounts({ day, schoolId }: { day: CalendarDate; schoolId: number | null }): Promise<DayCounts> {
    const { rows } = await sql<DayCounts>`
      SELECT
        COUNT(DISTINCT user_id) FILTER (WHERE role = 'student' AND name = ANY(${ActivityRules.STUDENT_EVENTS})) AS "students",
        COUNT(DISTINCT user_id) FILTER (WHERE role = 'teacher' AND name = ANY(${ActivityRules.TEACHER_EVENTS})) AS "teachers",
        COUNT(DISTINCT user_id) FILTER (WHERE role = 'school_admin') AS "schoolAdmins",
        COUNT(*) FILTER (WHERE name = 'signup_completed' AND role IN ('student', 'teacher')) AS "signups",
        COUNT(*) FILTER (WHERE name = 'exercise_completed' AND role = 'student') AS "exercises"
      FROM analytics_events
      WHERE occurred_on = ${day} AND (${schoolId}::bigint IS NULL OR school_id = ${schoolId})`.execute(db())
    return only(rows)
  }

  /** Un jour est agrégé s'il a au moins une ligne « tous » : sans elle, null, même pour un établissement. */
  async countsAtHour({ day, hour, schoolId }: { day: CalendarDate; hour: number; schoolId: number | null }): Promise<DayCounts | null> {
    const index = sql.lit(Math.min(Math.max(Math.trunc(hour), 0), HOURS - 1) + 1) // tableaux Postgres : indices à partir de 1
    const { rows } = await sql<HourRow>`
      SELECT role, all_schools, school_id, actives_by_hour[${index}] AS actives, signups_by_hour[${index}] AS signups,
        exercises_by_hour[${index}] AS exercises
      FROM analytics_daily_actives
      WHERE day = ${day} AND (all_schools OR school_id = ${schoolId}::bigint)`.execute(db())
    if (!rows.some((row) => row.all_schools)) return null

    const chosen = rows.filter((row) => (schoolId === null ? row.all_schools : row.school_id === schoolId && !row.all_schools))
    const sum = (roles: readonly string[], key: "actives" | "signups" | "exercises") =>
      chosen.reduce((total, row) => (roles.includes(row.role) ? total + (row[key] ?? 0) : total), 0)
    return {
      students: sum(["student"], "actives"),
      teachers: sum(["teacher"], "actives"),
      schoolAdmins: sum(["school_admin"], "actives"),
      signups: sum(["student", "teacher"], "signups"),
      exercises: sum(["student"], "exercises"),
    }
  }

  async dailyActives(input: {
    from: CalendarDate
    to: CalendarDate
    roles: readonly string[]
    schoolId: number | null
  }): Promise<DayActives[]> {
    const roles: Role[] = ActivityRules.ROLES.filter((role) => input.roles.includes(role))
    if (roles.length === 0) return []
    let scope = db()
      .selectFrom("analytics_daily_actives")
      .where("day", ">=", input.from)
      .where("day", "<=", input.to)
      .where("role", "in", roles)
      .where("all_schools", "=", input.schoolId === null)
    if (input.schoolId !== null) scope = scope.where("school_id", "=", input.schoolId)
    return scope
      .groupBy("day")
      .orderBy("day")
      .select(({ fn }) => ["day", fn.sum<number>("dau").as("dau"), fn.sum<number>("wau").as("wau"), fn.sum<number>("mau").as("mau")])
      .execute()
  }

  async firstRolledDay(): Promise<CalendarDate | null> {
    return (await rolledDays()).first
  }

  async rolledThrough(): Promise<CalendarDate | null> {
    return (await rolledDays()).last
  }

  async activeSchools({ since }: { since: CalendarDate }): Promise<SchoolOption[]> {
    const rows = await db()
      .selectFrom("schools")
      .where("id", "in", (nested) =>
        nested
          .selectFrom("analytics_daily_actives")
          .where("all_schools", "=", false)
          .where("day", ">=", since)
          .where("school_id", "is not", null)
          .select((column) => column.ref("school_id").$notNull().as("school_id")),
      )
      .orderBy("name")
      .orderBy("id")
      .select(["public_id", "name"])
      .execute()
    return rows.map((row) => ({ publicId: row.public_id, name: row.name }))
  }

  async schoolIdFor({ publicId }: { publicId: unknown }): Promise<number | null> {
    if (typeof publicId !== "string" || !SCHOOL_PUBLIC_ID.test(publicId)) return null
    const row = await db().selectFrom("schools").where("public_id", "=", publicId).select("id").executeTakeFirst()
    return row?.id ?? null
  }

  /** Une seule requête : la taille de la cohorte et, pour chaque décalage de 1 à 30 jours, les membres actifs ce jour-là. */
  async cohortReturns(input: {
    population: Population
    from: CalendarDate
    to: CalendarDate
    schoolId: number | null
  }): Promise<CohortReturns> {
    const { population, from, to, schoolId } = input
    if (!Object.hasOwn(COHORT_TABLES, population)) throw new Error(`population inconnue : ${String(population)}`)
    const active = OFFSETS.map((offset) => sql`COUNT(*) FILTER (WHERE ${sql.lit(offset)} = ANY(active_offsets))`)
    const { rows } = await sql<{ size: number; returns: number[] }>`
      SELECT COUNT(*) AS size, ARRAY[${sql.join(active)}] AS returns
      FROM ${sql.table(COHORT_TABLES[population])}
      WHERE signed_up_on BETWEEN ${from} AND ${to} AND (${schoolId}::bigint IS NULL OR school_id = ${schoolId})`.execute(db())
    const { size, returns } = only(rows)
    return { size, returns: new Map(OFFSETS.map((offset, index) => [offset, returns[index] ?? 0])) }
  }
}

const rolledDays = () =>
  db()
    .selectFrom("analytics_daily_actives")
    .where("all_schools", "=", true)
    .select(({ fn }) => [fn.min("day").as("first"), fn.max("day").as("last")])
    .executeTakeFirstOrThrow()

/** Un agrégat sans GROUP BY rend toujours une ligne. */
function only<T>(rows: readonly T[]): T {
  const [row] = rows
  if (row === undefined) throw new Error("agrégat sans ligne")
  return row
}
