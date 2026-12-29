import { sql } from "@lnclass/db"
import { Definitions } from "@lnclass/domain/analytics/entities/definitions"
import { round } from "@lnclass/domain/analytics/entities/rounding"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import {
  type TeacherFunnel,
  type TeacherFunnelChannel,
  type TeacherFunnelDrop,
  TeacherFunnelReadPort,
  type TeacherFunnelRow,
  type TeacherFunnelStep,
} from "@lnclass/domain/analytics/ports/teacher-funnel-read-port"
import { addDays, type CalendarDate, daysBetween, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { Sql } from "./sql.ts"

const { STEPS } = TeacherFunnelReadPort
const COHORT_WEEKS = 4
const FOLLOW_DAYS = 14
const DROPS_SHOWN = 2
const OWN_EVENTS = ["school_joined", "class_created", "class_link_shared", "assignment_created"]
const CLASS_EVENTS = ["signup_completed", "classroom_joined", "exercise_completed"]

type Teacher = { user_id: number; at: Date; school_id: number | null; channel: string }
type OwnEvent = { user_id: number; name: string; classroom_id: number | null; at: Date }
type ClassEvent = { classroom_id: number; user_id: number; name: string; at: Date }
type Times = Record<TeacherFunnelStep, Date | null>
/** Une enseignante de la cohorte et l'instant où elle a franchi chaque marche (null : pas franchie). */
type Follow = { teacher: Teacher; times: Times }

/**
 * Entonnoir des enseignants : la cohorte des 4 semaines qui finissent à la semaine choisie, chacun suivi 14 jours. Une marche ne compte que
 * si la précédente est franchie. Trois requêtes, quel que soit le nombre d'enseignants. Les instants se comparent à la seconde.
 */
export class TeacherFunnelQuery implements TeacherFunnelReadPort {
  async funnel({ week }: { week: SchoolWeek }): Promise<TeacherFunnel> {
    const follows = await followed(await signups(week.shift(1 - COHORT_WEEKS).monday, week.sunday), week.sunday)
    const steps = buildSteps(follows)
    return { steps, drops: drops(steps), channels: channels(follows) }
  }
}

const signups = (from: CalendarDate, to: CalendarDate): Promise<Teacher[]> =>
  Sql.rows(sql<Teacher>`
    SELECT DISTINCT ON (user_id) user_id, date_trunc('second', occurred_at) AS at, school_id, COALESCE(properties->>'flow', 'other') AS channel
    FROM analytics_events
    WHERE name = 'signup_completed' AND role = 'teacher' AND user_id IS NOT NULL
      AND occurred_on BETWEEN ${Sql.day(from)} AND ${Sql.day(to)}
    ORDER BY user_id, occurred_at, id`)

const ownEvents = (userIds: number[], lastDay: CalendarDate): Promise<OwnEvent[]> =>
  Sql.rows(sql<OwnEvent>`
    SELECT user_id, name, classroom_id, date_trunc('second', occurred_at) AS at FROM analytics_events
    WHERE role = 'teacher' AND user_id = ANY(${userIds}) AND name = ANY(${OWN_EVENTS})
      AND occurred_on <= ${Sql.day(addDays(lastDay, FOLLOW_DAYS))}`)

/** Le premier fait de chaque élève par classe et par nom. */
async function classEvents(classroomIds: number[], lastDay: CalendarDate): Promise<ClassEvent[]> {
  if (classroomIds.length === 0) return []
  return Sql.rows(sql<ClassEvent>`
    SELECT classroom_id, user_id, name, date_trunc('second', MIN(occurred_at)) AS at FROM analytics_events
    WHERE role = 'student' AND user_id IS NOT NULL AND classroom_id = ANY(${classroomIds}) AND name = ANY(${CLASS_EVENTS})
      AND occurred_on <= ${Sql.day(addDays(lastDay, FOLLOW_DAYS))}
    GROUP BY classroom_id, user_id, name`)
}

async function followed(teachers: Teacher[], lastDay: CalendarDate): Promise<Follow[]> {
  if (teachers.length === 0) return []
  const own = Map.groupBy(
    await ownEvents(
      teachers.map((teacher) => teacher.user_id),
      lastDay,
    ),
    (row) => row.user_id,
  )
  const classrooms = new Map([...own].map(([userId, rows]) => [userId, createdClassrooms(rows)]))
  const byClass = Map.groupBy(await classEvents([...new Set([...classrooms.values()].flat())], lastDay), (row) => row.classroom_id)
  return teachers.map((teacher) => {
    const until = new Date(teacher.at.getTime() + FOLLOW_DAYS * 86_400_000)
    const covers = (at: Date) => at >= teacher.at && at <= until
    const mine = (own.get(teacher.user_id) ?? []).filter((row) => covers(row.at))
    const mates = (classrooms.get(teacher.user_id) ?? []).map((id) => (byClass.get(id) ?? []).filter((row) => covers(row.at)))
    return { teacher, times: stepTimes(teacher, mine, mates) }
  })
}

const createdClassrooms = (rows: readonly OwnEvent[]): number[] => [
  ...new Set(rows.flatMap((row) => (row.name === "class_created" && row.classroom_id !== null ? [row.classroom_id] : []))),
]

/** `mates` : les faits des élèves dans la fenêtre, classe par classe. */
function stepTimes(teacher: Teacher, mine: readonly OwnEvent[], mates: readonly ClassEvent[][]): Times {
  const first = (name: string) => earliest(mine.filter((row) => row.name === name).map((row) => row.at))
  const activeClasses = mates.map((rows) => fifthStudent(rows, ["exercise_completed"]))
  const found: Times = {
    signed_up: teacher.at,
    school_joined: teacher.school_id === null ? first("school_joined") : teacher.at,
    classes_chosen: first("class_created"),
    link_shared: first("class_link_shared"),
    students_joined: fifthStudent(mates.flat(), ["signup_completed", "classroom_joined"]),
    first_assignment: first("assignment_created"),
    active_class: earliest(activeClasses.filter((at) => at !== null)),
  }
  let reached = true
  for (const step of STEPS) {
    reached &&= found[step] !== null
    if (!reached) found[step] = null
  }
  return found
}

/** L'instant où le cinquième élève distinct a fait l'un de ces gestes. */
function fifthStudent(rows: readonly ClassEvent[], names: readonly string[]): Date | null {
  const byStudent = Map.groupBy(
    rows.filter((row) => names.includes(row.name)),
    (row) => row.user_id,
  )
  const firsts = [...byStudent.values()].map((mine) => Math.min(...mine.map((row) => row.at.getTime()))).sort((a, b) => a - b)
  const fifth = firsts[Definitions.TEACHER_ACTIVATION_STUDENTS - 1]
  return fifth === undefined ? null : new Date(fifth)
}

const earliest = (times: readonly Date[]): Date | null =>
  times.reduce<Date | null>((first, at) => (first === null || at < first ? at : first), null)

function buildSteps(follows: readonly Follow[]): TeacherFunnelRow[] {
  let previous: number | null = null
  return STEPS.map((step) => {
    const days = follows.flatMap(({ teacher, times }) => {
      const at = times[step]
      return at === null ? [] : [daysBetween(toCalendarDate(teacher.at), toCalendarDate(at))]
    })
    const row = {
      step,
      count: days.length,
      share: Definitions.rate(days.length, follows.length),
      conversion: Definitions.rate(days.length, previous),
      medianDays: step === "signed_up" ? null : median(days),
    }
    previous = days.length
    return row
  })
}

function median(values: readonly number[]): number | null {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const high = sorted[middle]
  if (high === undefined) return null
  return sorted.length % 2 === 1 ? high : round(((sorted[middle - 1] ?? high) + high) / 2)
}

const drops = (steps: readonly TeacherFunnelRow[]): TeacherFunnelDrop[] =>
  steps
    .flatMap((after, index) => {
      const before = steps[index - 1]
      if (!before || after.conversion === null || after.count >= before.count) return []
      return [{ from: before.step, to: after.step, lost: before.count - after.count, rate: round(100 - after.conversion, 1) }]
    })
    .sort((a, b) => b.rate - a.rate || b.lost - a.lost)
    .slice(0, DROPS_SHOWN)

const channels = (follows: readonly Follow[]): TeacherFunnelChannel[] =>
  [...Map.groupBy(follows, ({ teacher }) => teacher.channel)]
    .map(([channel, group]) => {
      const active = group.filter(({ times }) => times.active_class !== null).length
      return { channel, signups: group.length, activeRate: Definitions.rate(active, group.length) }
    })
    .sort((a, b) => b.signups - a.signups || (a.channel < b.channel ? -1 : 1))
