import { db, sql } from "@lnclass/db"
import { CockpitRules } from "@lnclass/domain/analytics/entities/cockpit-rules"
import { SchoolTrend } from "@lnclass/domain/analytics/entities/school-trend"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { SchoolHealth } from "@lnclass/domain/analytics/ports/school-health-read-port"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"

const WEEKS_BACK = 4
const ORDER = { at_risk: 0, stable: 1, growing: 2 } as const

type Counts = ReadonlyMap<number, number>

/** Établissements actifs entre S-4 et S : la série d'élèves, la tendance, les parts d'enseignants et de classes actifs. */
export class SchoolHealthQuery {
  async call({ week }: { week: SchoolWeek }): Promise<SchoolHealth[]> {
    const mondays = Array.from({ length: WEEKS_BACK + 1 }, (_, index) => week.shift(index - WEEKS_BACK).monday)
    const learners = await learnersBySchool(mondays)
    const teachers = await teachersBySchool(week)
    const classes = await activeClasses(week)
    const assigned = await assignedSchoolIds(week)
    const schools = await schoolsNamed([...new Set([...learners.keys(), ...teachers.keys()])])
    const totals = await totalsFor(schools.map((school) => school.id))

    return schools
      .map((school): SchoolHealth => {
        const series = mondays.map((monday) => learners.get(school.id)?.get(monday) ?? 0)
        const trend = new SchoolTrend({
          learnersStart: series[0] ?? 0,
          learnersNow: series.at(-1) ?? 0,
          recentAssignment: assigned.has(school.id),
        })
        return {
          schoolId: school.id,
          publicId: school.public_id,
          name: school.name,
          drena: school.drena,
          series,
          trend,
          teachersActive: teachers.get(school.id) ?? 0,
          teachersTotal: totals.teachers.get(school.id) ?? 0,
          classesActive: classes.get(school.id) ?? 0,
          classesTotal: totals.classes.get(school.id) ?? 0,
        }
      })
      .filter(({ trend, teachersActive }) => trend.learnersStart > 0 || trend.learnersNow > 0 || teachersActive > 0)
      .sort(
        (a, b) =>
          ORDER[a.trend.status] - ORDER[b.trend.status] ||
          (a.trend.change ?? 0) - (b.trend.change ?? 0) ||
          (a.name < b.name ? -1 : Number(a.name > b.name)),
      )
  }
}

async function learnersBySchool(mondays: readonly CalendarDate[]): Promise<Map<number, Map<CalendarDate, number>>> {
  const { rows } = await sql<{ school_id: number; monday: CalendarDate; users: number }>`
    SELECT school_id, week_start AS monday, COUNT(DISTINCT user_id) AS users FROM analytics_weekly_actives
    WHERE role = 'student' AND week_start = ANY(${mondays}::date[]) AND school_id IS NOT NULL
    GROUP BY school_id, week_start`.execute(db())
  const bySchool = new Map<number, Map<CalendarDate, number>>()
  for (const { school_id, monday, users } of rows) bySchool.set(school_id, (bySchool.get(school_id) ?? new Map()).set(monday, users))
  return bySchool
}

async function teachersBySchool(week: SchoolWeek): Promise<Counts> {
  const { rows } = await sql<{ school_id: number; count: number }>`
    SELECT school_id, COUNT(DISTINCT user_id) AS count FROM analytics_weekly_actives
    WHERE role = 'teacher' AND week_start = ${week.monday} AND school_id IS NOT NULL GROUP BY school_id`.execute(db())
  return bySchoolId(rows)
}

/** Classes avec assez d'élèves apprenants dans la semaine, comptées par établissement. */
async function activeClasses(week: SchoolWeek): Promise<Counts> {
  const { rows } = await sql<{ school_id: number; count: number }>`
    SELECT school_id, COUNT(*) AS count FROM (
      SELECT school_id, classroom_id FROM analytics_weekly_actives
      WHERE role = 'student' AND week_start = ${week.monday} AND school_id IS NOT NULL AND classroom_id IS NOT NULL
      GROUP BY school_id, classroom_id HAVING COUNT(DISTINCT user_id) >= ${CockpitRules.ACTIVE_CLASS_MIN_LEARNERS}
    ) busy GROUP BY school_id`.execute(db())
  return bySchoolId(rows)
}

/** Établissements où un exercice a été donné dans les 14 derniers jours de la semaine. */
async function assignedSchoolIds(week: SchoolWeek): Promise<Set<number>> {
  const rows = await db()
    .selectFrom("analytics_events")
    .where("name", "=", "assignment_created")
    .where("occurred_on", ">=", addDays(week.sunday, -(SchoolTrend.QUIET_DAYS - 1)))
    .where("occurred_on", "<=", week.sunday)
    .where("school_id", "is not", null)
    .select((column) => column.ref("school_id").$notNull().as("school_id"))
    .distinct()
    .execute()
  return new Set(rows.map((row) => row.school_id))
}

const schoolsNamed = async (ids: number[]) =>
  ids.length === 0
    ? []
    : db()
        .selectFrom("schools")
        .innerJoin("drenas", "drenas.id", "schools.drena_id")
        .where("schools.id", "in", ids)
        .select(["schools.id", "schools.public_id", "schools.name", "drenas.name as drena"])
        .execute()

async function totalsFor(schoolIds: number[]): Promise<{ teachers: Counts; classes: Counts }> {
  if (schoolIds.length === 0) return { teachers: new Map(), classes: new Map() }
  const teachers = await db()
    .selectFrom("teacher_schools")
    .where("school_id", "in", schoolIds)
    .groupBy("school_id")
    .select(({ fn }) => ["school_id", fn.countAll<number>().as("count")])
    .execute()
  const classes = await db()
    .selectFrom("classrooms")
    .where("school_id", "in", schoolIds)
    .where("status", "=", "active")
    .groupBy("school_id")
    .select(({ fn }) => ["school_id", fn.countAll<number>().as("count")])
    .execute()
  return { teachers: bySchoolId(teachers), classes: bySchoolId(classes) }
}

const bySchoolId = (rows: readonly { school_id: number; count: number }[]): Counts => new Map(rows.map((row) => [row.school_id, row.count]))
