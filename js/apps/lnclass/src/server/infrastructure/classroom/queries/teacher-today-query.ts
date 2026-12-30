import { db, sql } from "@lnclass/db"
import { ClassRemediation } from "@lnclass/domain/assessment/entities/class-remediation"
import { LevelShortName } from "@lnclass/domain/classroom/entities/level-short-name"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import {
  TeacherToday,
  type TeacherTodayFacts,
  type TeacherTodayOverdue,
  type TeacherTodayQuestion,
  type TeacherTodayRemediation,
} from "@lnclass/domain/classroom/entities/teacher-today"
import { addDays, type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { SqlBool } from "kysely"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import { AssignmentFollowUpQuery } from "./assignment-follow-up-query.ts"

type Overdue = Awaited<ReturnType<typeof overdueAssignments>>[number]
type Students = Map<number, number[]>
type Totals = { active: number; last: CalendarDate }
type Remediation = Pick<TeacherTodayRemediation, "questions" | "exercise">

/** Les faits de « À faire aujourd'hui », une ligne par classe de l'enseignant. Un nombre fixe de requêtes, aucun cache. */
export class TeacherTodayQuery {
  /** schoolId : l'établissement courant (ADR-0094 §4.6) ; today : le jour d'Abidjan, qui fixe aussi l'année scolaire (ADR-0041). */
  async call(input: { teacherId: number; schoolId: number; today?: CalendarDate }): Promise<TeacherTodayFacts[]> {
    const { teacherId, schoolId, today = toCalendarDate(systemClock.now()) } = input
    const rows = await classrooms(teacherId, schoolId, today)
    if (rows.length === 0) return []
    const ids = rows.map(({ id }) => id)
    const students = await presentStudents(ids)
    const totals = await assignmentTotals(ids)
    const overdue = await overdueAssignments(teacherId, schoolId, ids, today)
    const missing = await missingCounts(overdue, students)
    // Du plus ancien au plus récent : la relance vise le premier incomplet, la remédiation le dernier.
    const byClassroom = Map.groupBy(
      overdue.sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.id - b.id)),
      ({ classroomId }) => classroomId,
    )
    const chases = new Map([...byClassroom].map(([id, list]) => [id, list.find((assignment) => (missing.get(assignment.id) ?? 0) > 0)]))
    const latest = new Map([...byClassroom].map(([id, list]) => [id, list.at(-1)]))
    const reminded = await remindedToday(defined(chases), today)
    const viewed = await viewedAfterDue(teacherId, defined(latest))
    const remediations = await remediationData(defined(latest), students)

    return rows.map((row): TeacherTodayFacts => {
      const { active, last } = totals.get(row.id) ?? { active: 0, last: null }
      return {
        publicId: row.publicId,
        name: row.name,
        levelShort: LevelShortName.for({ level: row.levelName, series: row.seriesName }),
        levelSlug: row.levelSlug,
        seriesSlug: row.seriesSlug,
        present: students.get(row.id)?.length ?? 0,
        activeAssignments: active,
        lastAssignedOn: last,
        overdue: overdueOf(chases.get(row.id), missing, reminded),
        remediation: remediationOf(latest.get(row.id), remediations.get(row.id), viewed),
      }
    })
  }
}

const defined = (assignments: Map<number, Overdue | undefined>): Overdue[] => [...assignments.values()].filter((row) => row !== undefined)

function overdueOf(assignment: Overdue | undefined, missing: Map<number, number>, reminded: Set<number>): TeacherTodayOverdue | null {
  if (!assignment) return null
  const { id, publicId: assignmentPublicId, title, dueOn } = assignment
  return { assignmentPublicId, title, dueOn, missing: missing.get(id) ?? 0, remindedToday: reminded.has(id) }
}

function remediationOf(
  assignment: Overdue | undefined,
  data: Remediation | undefined,
  viewed: Set<number>,
): TeacherTodayRemediation | null {
  if (!assignment || !data) return null
  const { id, publicId: assignmentPublicId, dueOn } = assignment
  return { assignmentPublicId, dueOn, ...data, viewedAfterDue: viewed.has(id) }
}

/** Dans l'ordre (niveau, nom). */
async function classrooms(teacherId: number, schoolId: number, today: CalendarDate) {
  const rows = await db()
    .selectFrom("classrooms")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .innerJoin("teacher_classrooms", "teacher_classrooms.classroom_id", "classrooms.id")
    .leftJoin("series", "series.id", "classrooms.series_id")
    .where("teacher_classrooms.teacher_id", "=", teacherId)
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", SchoolYear.current(today))
    .select([
      "classrooms.id",
      "classrooms.public_id as publicId",
      "classrooms.name",
      "levels.name as levelName",
      "levels.position",
      "levels.slug as levelSlug",
      "series.name as seriesName",
      "series.slug as seriesSlug",
    ])
    .execute()
  return rows.sort((a, b) => a.position - b.position || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

/** classe => élèves présents : adhésion non quittée, compte non anonymisé (ADR-0072 §4.4). */
async function presentStudents(classroomIds: number[]): Promise<Students> {
  const rows = await db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classroom_students.classroom_id", "in", classroomIds)
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)
    .select(["classroom_students.classroom_id", "classroom_students.student_id"])
    .execute()
  return new Map([...Map.groupBy(rows, (row) => row.classroom_id)].map(([id, list]) => [id, list.map((row) => row.student_id)]))
}

/** classe => devoirs actifs, et date du dernier devoir donné (tout statut). */
async function assignmentTotals(classroomIds: number[]): Promise<Map<number, Totals>> {
  const rows = await db()
    .selectFrom("classroom_assignments")
    .where("classroom_id", "in", classroomIds)
    .groupBy("classroom_id")
    .select(["classroom_id", sql<number>`COUNT(*) FILTER (WHERE status = 'active')`.as("active"), sql<Date>`MAX(assigned_at)`.as("last")])
    .execute()
  return new Map(rows.map(({ classroom_id, active, last }) => [classroom_id, { active, last: toCalendarDate(last) }]))
}

/** Les devoirs actifs échus dans la fenêtre, d'un exercice de ses matières de cet établissement (ADR-0103) : l'accès du suivi. */
const overdueAssignments = (teacherId: number, schoolId: number, classroomIds: number[], today: CalendarDate) =>
  AssignmentFollowUpQuery.exerciseAssignments()
    .where("classroom_assignments.status", "=", "active")
    .where("classroom_assignments.classroom_id", "in", classroomIds)
    .where("classroom_assignments.due_on", ">=", addDays(today, -TeacherToday.WINDOW_DAYS))
    .where("classroom_assignments.due_on", "<=", addDays(today, -1))
    .where(
      "courses.material_id",
      "in",
      db()
        .selectFrom("teacher_school_materials")
        .where("teacher_id", "=", teacherId)
        .where("school_id", "=", schoolId)
        .select("material_id"),
    )
    .select([
      "classroom_assignments.id",
      "classroom_assignments.public_id as publicId",
      "classroom_assignments.classroom_id as classroomId",
      "classroom_assignments.due_on as dueOn",
      "exercises.id as exerciseId",
      "exercises.title",
      "exercises.essential_id as essentialId",
    ])
    .$narrowType<{ dueOn: CalendarDate }>()
    .execute()

/** assignation => nombre d'élèves présents qui ne l'ont pas rendue. */
async function missingCounts(assignments: Overdue[], students: Students): Promise<Map<number, number>> {
  if (assignments.length === 0) return new Map()
  const ids = assignments.map(({ id }) => id)
  const rows = await db()
    .selectFrom("exercise_sessions")
    .where("status", "=", "completed")
    .where("classroom_assignment_id", "in", ids)
    .select(["classroom_assignment_id", "student_id"])
    .distinct()
    .execute()
  const done = new Set(rows.map((row) => `${row.classroom_assignment_id}/${row.student_id}`))
  return new Map(
    assignments.map(({ id, classroomId }) => [
      id,
      (students.get(classroomId) ?? []).filter((student) => !done.has(`${id}/${student}`)).length,
    ]),
  )
}

const ASSIGNMENT_ID = sql<string>`properties->>'assignment_id'`
const about = (assignments: Overdue[]) => sql<SqlBool>`${ASSIGNMENT_ID} = ANY(${assignments.map(({ id }) => String(id))}::text[])`

/** Les devoirs relancés aujourd'hui, par n'importe qui. */
async function remindedToday(assignments: Overdue[], today: CalendarDate): Promise<Set<number>> {
  if (assignments.length === 0) return new Set()
  const rows = await db()
    .selectFrom("analytics_events")
    .where("name", "=", "reminder_sent")
    .where("occurred_on", "=", today)
    .where(about(assignments))
    .select(ASSIGNMENT_ID.as("id"))
    .execute()
  return new Set(rows.map(({ id }) => Number(id)))
}

/** Les devoirs dont l'enseignant a ouvert le suivi après l'échéance. */
async function viewedAfterDue(teacherId: number, assignments: Overdue[]): Promise<Set<number>> {
  if (assignments.length === 0) return new Set()
  const rows = await db()
    .selectFrom("analytics_events")
    .where("name", "=", "followup_viewed")
    .where("user_id", "=", teacherId)
    .where(about(assignments))
    .select([ASSIGNMENT_ID.as("id"), "occurred_on as day"])
    .execute()
  const dueOn = new Map(assignments.map((assignment) => [String(assignment.id), assignment.dueOn]))
  return new Set(rows.filter(({ id, day }) => day > (dueOn.get(id) ?? day)).map(({ id }) => Number(id)))
}

/** classe => questions du devoir échu le plus récent, et s'il a un exercice de remédiation prêt. */
async function remediationData(assignments: Overdue[], students: Students): Promise<Map<number, Remediation>> {
  if (assignments.length === 0) return new Map()
  const answersOf = await answersByQuestion(assignments, students)
  const exerciseIds = assignments.map(({ exerciseId }) => exerciseId)
  const questions = await db()
    .selectFrom("questions")
    .where("exercise_id", "in", exerciseIds)
    .orderBy("exercise_id")
    .orderBy("position")
    .select(["id", "exercise_id"])
    .execute()
  const candidatesOf = await candidates(assignments.flatMap(({ essentialId }) => essentialId ?? []))
  return new Map(
    assignments.map(({ id, classroomId, exerciseId, essentialId }) => {
      const exercises = (essentialId === null ? undefined : candidatesOf.get(essentialId)) ?? []
      const own = questions.filter((question) => question.exercise_id === exerciseId)
      return [
        classroomId,
        {
          questions: own.map((question, index): TeacherTodayQuestion => {
            const answers = answersOf.get(`${id}/${question.id}`) ?? []
            return { number: index + 1, correct: answers.filter(Boolean).length, answered: answers.length }
          }),
          exercise: ClassRemediation.pick({ exercises, assignedExerciseId: exerciseId }) !== null,
        },
      ]
    }),
  )
}

/** « assignation/question » => [juste ?] : une tentative par élève présent, celle de sa meilleure session (la plus récente à égalité). */
async function answersByQuestion(assignments: Overdue[], students: Students): Promise<Map<string, boolean[]>> {
  const present = new Map(assignments.map(({ id, classroomId }) => [id, new Set(students.get(classroomId))]))
  const sessions = await db()
    .selectFrom("exercise_sessions")
    .where("classroom_assignment_id", "in", [...present.keys()])
    .where("status", "=", "completed")
    .orderBy("completed_at")
    .orderBy("id")
    .select(["classroom_assignment_id", "student_id", "id", "score_percent"])
    .$narrowType<{ classroom_assignment_id: number; score_percent: number }>()
    .execute()
  const best = new Map<string, (typeof sessions)[number]>()
  for (const session of sessions) {
    if (!present.get(session.classroom_assignment_id)?.has(session.student_id)) continue
    const key = `${session.classroom_assignment_id}/${session.student_id}`
    if (session.score_percent >= (best.get(key)?.score_percent ?? 0)) best.set(key, session)
  }
  const assignmentOf = new Map([...best.values()].map((session) => [session.id, session.classroom_assignment_id]))
  const attempts = await db()
    .selectFrom("question_attempts")
    .where("exercise_session_id", "=", anyId([...assignmentOf.keys()]))
    .select(["exercise_session_id", "question_id", "correct"])
    .execute()
  const grouped = Map.groupBy(attempts, (attempt) => `${assignmentOf.get(attempt.exercise_session_id)}/${attempt.question_id}`)
  return new Map([...grouped].map(([key, list]) => [key, list.map(({ correct }) => correct)]))
}

/** notion => les exercices publiés de la fiche, rangés par (position, id) comme RemediationPick l'attend. */
async function candidates(essentialIds: number[]) {
  const rows = await db()
    .selectFrom("exercises")
    .where("essential_id", "=", anyId(essentialIds))
    .where("status", "=", "published")
    .orderBy("position")
    .orderBy("id")
    .select(["essential_id", "id", "exercise_type as exerciseType"])
    .execute()
  return Map.groupBy(rows, (row) => row.essential_id)
}
