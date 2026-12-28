import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { PedagogyReportPrompt, type ReportGap } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { SchoolKey } from "./briefing-inputs-query.ts"

type Window = { schoolId: number; year: string; since: Date }

const GAPS = 5

/** Les élèves de l'école : classe principale, active, de l'année, compte non anonymisé (comme SchoolUsageQuery). */
const students = (year: string) => sql`
  FROM exercise_sessions
  JOIN classroom_students ON classroom_students.student_id = exercise_sessions.student_id
    AND classroom_students."primary" AND classroom_students.left_at IS NULL
  JOIN classrooms ON classrooms.id = classroom_students.classroom_id
    AND classrooms.status = 'active' AND classrooms.school_year = ${year}
  JOIN users ON users.id = exercise_sessions.student_id AND users.anonymized_at IS NULL`

async function activeStudents({ schoolId, year, since }: Window): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    SELECT COUNT(DISTINCT exercise_sessions.student_id) AS count ${students(year)}
    WHERE classrooms.school_id = ${schoolId} AND exercise_sessions.started_at >= ${since}`.execute(db())
  return rows[0]?.count ?? 0
}

type Subject = { name: string; category: string | null; count: number; sum: number | null }
async function subjectsOf({ schoolId, year, since }: Window): Promise<Subject[]> {
  const { rows } = await sql<Subject>`
    SELECT materials.name, materials.category, COUNT(*) AS count, SUM(exercise_sessions.score_percent) AS sum ${students(year)}
    JOIN exercises ON exercises.id = exercise_sessions.exercise_id
    JOIN courses ON courses.id = exercises.course_id
    JOIN materials ON materials.id = courses.material_id
    WHERE classrooms.school_id = ${schoolId} AND exercise_sessions.started_at >= ${since} AND exercise_sessions.status = 'completed'
    GROUP BY materials.id, materials.name, materials.category
    ORDER BY materials.name, materials.id`.execute(db())
  return rows
}

/** Devoirs donnés sur la période (non archivés) et, pour chacun, les élèves présents de sa classe qui devaient le rendre. */
async function assignmentsOf({ schoolId, year, since }: Window): Promise<{ count: number; expected: number }> {
  const { rows } = await sql<{ count: number; expected: number }>`
    SELECT COUNT(*) AS count, COALESCE(SUM((SELECT COUNT(*) FROM classroom_students
      JOIN users ON users.id = classroom_students.student_id AND users.anonymized_at IS NULL
      WHERE classroom_students.classroom_id = classroom_assignments.classroom_id AND classroom_students.left_at IS NULL)), 0) AS expected
    FROM classroom_assignments
    JOIN classrooms ON classrooms.id = classroom_assignments.classroom_id
      AND classrooms.status = 'active' AND classrooms.school_year = ${year}
    WHERE classrooms.school_id = ${schoolId} AND classroom_assignments.status = 'active'
      AND classroom_assignments.assigned_at >= ${since}`.execute(db())
  return rows[0] ?? { count: 0, expected: 0 }
}

/** Rendus : un élève présent avec au moins une session terminée sur le devoir, compté une fois par devoir. */
async function handedIn({ schoolId, year, since }: Window): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    SELECT COUNT(*) AS count FROM (
      SELECT DISTINCT exercise_sessions.classroom_assignment_id, exercise_sessions.student_id
      FROM exercise_sessions
      JOIN classroom_assignments ON classroom_assignments.id = exercise_sessions.classroom_assignment_id
      JOIN classrooms ON classrooms.id = classroom_assignments.classroom_id
        AND classrooms.status = 'active' AND classrooms.school_year = ${year}
      JOIN classroom_students ON classroom_students.classroom_id = classroom_assignments.classroom_id
        AND classroom_students.student_id = exercise_sessions.student_id AND classroom_students.left_at IS NULL
      JOIN users ON users.id = exercise_sessions.student_id AND users.anonymized_at IS NULL
      WHERE classrooms.school_id = ${schoolId} AND classroom_assignments.status = 'active'
        AND classroom_assignments.assigned_at >= ${since} AND exercise_sessions.status = 'completed'
    ) handed`.execute(db())
  return rows[0]?.count ?? 0
}

/** Fiches à revoir (lacunes en attente) des élèves de l'école, par nombre d'élèves décroissant : des titres, jamais un élève. */
async function gapsOf({ schoolId, year }: Window): Promise<ReportGap[]> {
  const { rows } = await sql<ReportGap>`
    SELECT essentials.name, courses.name AS "courseName", COUNT(DISTINCT knowledge_gaps.student_id) AS "studentsCount"
    FROM knowledge_gaps
    JOIN essentials ON essentials.id = knowledge_gaps.essential_id AND essentials.status = 'published'
    JOIN courses ON courses.id = essentials.course_id AND courses.status = 'published'
    JOIN classroom_students ON classroom_students.student_id = knowledge_gaps.student_id
      AND classroom_students."primary" AND classroom_students.left_at IS NULL
    JOIN classrooms ON classrooms.id = classroom_students.classroom_id AND classrooms.status = 'active'
    JOIN users ON users.id = knowledge_gaps.student_id AND users.anonymized_at IS NULL
    WHERE knowledge_gaps.status = 'pending' AND classrooms.school_id = ${schoolId} AND classrooms.school_year = ${year}
    GROUP BY essentials.id, essentials.name, courses.name
    ORDER BY COUNT(DISTINCT knowledge_gaps.student_id) DESC, essentials.name, essentials.id
    LIMIT ${GAPS}`.execute(db())
  return rows
}

const sumOf = (values: readonly (number | null)[]): number => values.reduce<number>((sum, value) => sum + (value ?? 0), 0)

/** Les chiffres pédagogiques d'une école sur 30 jours, agrégats seulement ; six requêtes, quel que soit le nombre d'élèves. */
export class PedagogyReportQuery {
  static readonly GAPS = GAPS

  /** null : école inconnue. Une école sans activité rend des zéros. */
  async call(input: SchoolKey & { today?: CalendarDate }): Promise<PedagogyReportPrompt | null> {
    const { today = toCalendarDate(systemClock.now()) } = input
    const schools = db().selectFrom("schools").select("id")
    const school = await ("schoolId" in input
      ? schools.where("id", "=", input.schoolId)
      : schools.where("public_id", "=", input.publicId)
    ).executeTakeFirst()
    if (!school) return null

    const window: Window = {
      schoolId: school.id,
      year: SchoolYear.current(today),
      since: startOfDay(addDays(today, 1 - PedagogyReportPrompt.WINDOW_DAYS)),
    }
    const subjects = await subjectsOf(window)
    const assignments = await assignmentsOf(window)
    const copies = sumOf(subjects.map((subject) => subject.count))
    const activeStudentsCount = await activeStudents(window)
    const handed = await handedIn(window)
    return new PedagogyReportPrompt({
      schoolId: school.id,
      activeStudentsCount,
      assignmentsCount: assignments.count,
      submissionRate: assignments.expected > 0 ? Math.min(Math.round((handed * 100) / assignments.expected), 100) : null,
      averagePercent: copies > 0 ? Math.round(sumOf(subjects.map((subject) => subject.sum)) / copies) : null,
      subjects: subjects.map(({ name, category, count, sum }) => ({
        name,
        category,
        averagePercent: Math.round((sum ?? 0) / count),
        sessionsCount: count,
      })),
      gaps: await gapsOf(window),
    })
  }
}
