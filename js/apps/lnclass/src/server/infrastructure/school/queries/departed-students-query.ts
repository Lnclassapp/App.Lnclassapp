import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type MedalCounts, Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { anyId, countsBy, fullName } from "./sql.ts"
import { sumMedals } from "./student-work-query.ts"

/**
 * La dernière classe de l'élève dans l'établissement ; submittedCount : devoirs rendus distincts ; medals : gagnées dans les
 * classes de l'établissement, par exercice, vide sans médaille.
 */
export type DepartedStudentsQueryRow = {
  displayName: string
  classroomName: string
  levelName: string
  schoolYear: string
  submittedCount: number
  medals: MedalCounts
}
export type DepartedStudentsQueryOverview = { schoolName: string | null; students: DepartedStudentsQueryRow[]; truncated: boolean }

const LIMIT = 200

/**
 * « Anciens élèves » de la direction : passés par ses classes, absents de ses classes de l'année, et leurs résultats obtenus chez
 * elle. Un compte anonymisé est exclu (ADR-0036 §4).
 */
export class DepartedStudentsQuery {
  static readonly LIMIT = LIMIT
  readonly #limit: number

  constructor({ limit = LIMIT }: { limit?: number } = {}) {
    this.#limit = limit
  }

  /**
   * schoolId vient toujours du compte de la direction, jamais de l'adresse ; search : un nom, sans casse ni accents. Les départs les
   * plus récents d'abord (année de la dernière classe), puis par nom.
   */
  async call(input: { schoolId: number; search?: string | null; today?: CalendarDate }): Promise<DepartedStudentsQueryOverview> {
    const { schoolId, search = "", today = toCalendarDate(systemClock.now()) } = input
    const departed = TextSearch.apply(departedFrom(schoolId, SchoolYear.current(today)), search, {
      columns: ["users.first_name || ' ' || users.last_name"],
    })
    const rows = await departed
      .orderBy("last_classroom.school_year", "desc")
      .orderBy("users.last_name")
      .orderBy("users.first_name")
      .orderBy("users.id")
      .limit(this.#limit + 1)
      .select(["users.id", "last_classroom.name as classroomName", "levels.name as levelName", "last_classroom.school_year as schoolYear"])
      .select(fullName().as("displayName"))
      .execute()
    const shown = rows.slice(0, this.#limit)
    const studentIds = shown.map(({ id }) => id)
    const totals = await submittedCounts(schoolId, studentIds)
    const medals = await Medals.byStudentInSchool({ schoolId, studentIds })
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select("name").executeTakeFirst()
    return {
      schoolName: school?.name ?? null,
      truncated: rows.length > this.#limit,
      students: shown.map(({ id, displayName, classroomName, levelName, schoolYear }) => ({
        displayName,
        classroomName,
        levelName,
        schoolYear,
        submittedCount: totals.get(id) ?? 0,
        medals: sumMedals([medals.get(id) ?? {}]),
      })),
    }
  }
}

/**
 * Les adhésions de l'établissement seul, lues une fois et groupées par élève : sa dernière classe, quittée ou non (la plus récemment
 * rejointe, la plus haute à égalité), et aucune adhésion présente. Présent : adhésion non quittée d'une classe active de l'année,
 * comme « Travail des élèves ». Sans adhésion ici, l'élève n'est jamais passé par l'établissement.
 */
const departedFrom = (schoolId: number, schoolYear: string) =>
  db()
    .selectFrom("users")
    .innerJoin(
      sql<{ student_id: number; classroom_id: number }>`(SELECT classroom_students.student_id, (array_agg(classroom_students.classroom_id
        ORDER BY classroom_students.joined_at DESC, classroom_students.id DESC))[1] AS classroom_id
        FROM classroom_students JOIN classrooms ON classrooms.id = classroom_students.classroom_id
        WHERE classrooms.school_id = ${schoolId} GROUP BY classroom_students.student_id
        HAVING NOT bool_or(classroom_students.left_at IS NULL AND classrooms.status = 'active'
        AND classrooms.school_year = ${schoolYear}))`.as("passed"),
      "passed.student_id",
      "users.id",
    )
    .innerJoin("classrooms as last_classroom", "last_classroom.id", "passed.classroom_id")
    .innerJoin("levels", "levels.id", "last_classroom.level_id")
    .where("users.role", "=", "student")
    .where("users.anonymized_at", "is", null)

/**
 * Les devoirs rendus dans les classes de l'établissement : sessions terminées d'une de ses assignations, remédiation comprise
 * (ADR-0072 §4.4), comme « Travail des élèves ».
 */
async function submittedCounts(schoolId: number, studentIds: number[]): Promise<Map<number, number>> {
  if (studentIds.length === 0) return new Map()
  return countsBy(
    await db()
      .selectFrom("exercise_sessions")
      .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .where("exercise_sessions.student_id", "=", anyId(studentIds))
      .where("exercise_sessions.status", "=", "completed")
      .where("classrooms.school_id", "=", schoolId)
      .groupBy("exercise_sessions.student_id")
      .select("exercise_sessions.student_id as key")
      .select(sql<number>`COUNT(DISTINCT exercise_sessions.classroom_assignment_id)`.as("count"))
      .execute(),
  )
}
