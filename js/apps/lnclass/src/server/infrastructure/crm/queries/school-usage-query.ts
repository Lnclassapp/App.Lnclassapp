import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { SchoolUsage } from "@lnclass/domain/crm/entities/school-usage"
import { Stage } from "@lnclass/domain/crm/entities/stage"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"

type Window = { ids: readonly number[]; year: string; since: Date }

/** Comptes rattachés, non anonymisés : enseignants, directions non archivées, élèves placés (classe principale, active, de l'année). */
const accountsOf = ({ ids, year }: Window) =>
  sql<{ schoolId: number; count: number; firstAttachedAt: Date }>`
    SELECT school_id AS "schoolId", COUNT(DISTINCT user_id) AS count, MIN(attached_at) AS "firstAttachedAt" FROM (
      SELECT teacher_schools.school_id AS school_id, teacher_schools.teacher_id AS user_id, teacher_schools.created_at AS attached_at
      FROM teacher_schools JOIN users ON users.id = teacher_schools.teacher_id
      WHERE teacher_schools.school_id = ANY(${ids}::bigint[]) AND users.anonymized_at IS NULL
      UNION ALL
      SELECT school_staffs.school_id, school_staffs.user_id, school_staffs.created_at
      FROM school_staffs JOIN users ON users.id = school_staffs.user_id
      WHERE school_staffs.school_id = ANY(${ids}::bigint[]) AND school_staffs.archived_at IS NULL AND users.anonymized_at IS NULL
      UNION ALL
      SELECT classrooms.school_id, classroom_students.student_id, classroom_students.joined_at
      FROM classroom_students
      JOIN classrooms ON classrooms.id = classroom_students.classroom_id
      JOIN users ON users.id = classroom_students.student_id
      WHERE classrooms.school_id = ANY(${ids}::bigint[]) AND classroom_students."primary" AND classroom_students.left_at IS NULL
        AND classrooms.status = 'active' AND classrooms.school_year = ${year} AND users.anonymized_at IS NULL
    ) attachments GROUP BY school_id`

const sessionsOf = ({ ids, year, since }: Window) =>
  sql<{ schoolId: number; lastAt: Date; activeCount: number }>`
    SELECT classrooms.school_id AS "schoolId", MAX(exercise_sessions.started_at) AS "lastAt",
           COUNT(DISTINCT exercise_sessions.student_id) FILTER (WHERE exercise_sessions.started_at >= ${since}) AS "activeCount"
    FROM exercise_sessions
    JOIN classroom_students ON classroom_students.student_id = exercise_sessions.student_id
      AND classroom_students."primary" AND classroom_students.left_at IS NULL
    JOIN classrooms ON classrooms.id = classroom_students.classroom_id
      AND classrooms.status = 'active' AND classrooms.school_year = ${year}
    JOIN users ON users.id = exercise_sessions.student_id AND users.anonymized_at IS NULL
    WHERE classrooms.school_id = ANY(${ids}::bigint[])
    GROUP BY classrooms.school_id`

const assignmentsOf = ({ ids }: Window) =>
  sql<{ schoolId: number; lastAt: Date }>`
    SELECT classrooms.school_id AS "schoolId", MAX(classroom_assignments.assigned_at) AS "lastAt"
    FROM classroom_assignments JOIN classrooms ON classrooms.id = classroom_assignments.classroom_id
    WHERE classrooms.school_id = ANY(${ids}::bigint[])
    GROUP BY classrooms.school_id`

const bySchool = <R extends { schoolId: number }>(rows: readonly R[]): Map<number, R> => new Map(rows.map((row) => [row.schoolId, row]))

/** Usage réel d'un lot d'écoles, mêmes définitions que TeamDashboardQuery ; trois requêtes, quel que soit le nombre d'écoles. */
export class SchoolUsageQuery {
  /** Une entrée par école demandée, des zéros si rien n'est rattaché. */
  async call(input: { schoolIds: readonly number[]; today?: CalendarDate }): Promise<Map<number, SchoolUsage>> {
    const { today = toCalendarDate(systemClock.now()) } = input
    const ids = [...new Set(input.schoolIds)]
    if (ids.length === 0) return new Map()

    const window = { ids, year: SchoolYear.current(today), since: startOfDay(addDays(today, 1 - Stage.ACTIVE_WINDOW)) }
    const accounts = bySchool((await accountsOf(window).execute(db())).rows)
    const sessions = bySchool((await sessionsOf(window).execute(db())).rows)
    const assignments = bySchool((await assignmentsOf(window).execute(db())).rows)
    return new Map(
      ids.map((schoolId) => {
        const attached = accounts.get(schoolId)
        const session = sessions.get(schoolId)
        const activity = [session?.lastAt, assignments.get(schoolId)?.lastAt].flatMap((at) => (at ? [toCalendarDate(at)] : []))
        const usage = new SchoolUsage({
          schoolId,
          accountsCount: attached?.count ?? 0,
          activeStudentsCount: session?.activeCount ?? 0,
          lastActivityOn: activity.sort().at(-1) ?? null,
          firstAttachedOn: attached ? toCalendarDate(attached.firstAttachedAt) : null,
        })
        return [schoolId, usage]
      }),
    )
  }
}
