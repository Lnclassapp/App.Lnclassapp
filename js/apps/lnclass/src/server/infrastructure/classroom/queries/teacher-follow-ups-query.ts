import { db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { addDays, type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { AssignmentFollowUpQuery } from "./assignment-follow-up-query.ts"

/** pending, done : les élèves présents qui ne l'ont pas encore fait, et ceux qui l'ont fait ; present : ceux de la classe. */
export type TeacherFollowUpRow = {
  publicId: string
  exerciseTitle: string
  classroomPublicId: string
  classroomName: string
  dueOn: CalendarDate | null
  pending: number
  done: number
  present: number
  materialName: string
  materialSlug: string
  materialCategory: string
}

/** Cette semaine : échéance dans les 7 prochains jours, ou passée depuis 14 jours au plus. */
const AHEAD = 7
const BEHIND = 14

/** « Historique » de la semaine de l'accueil enseignant : les exercices assignés de ses classes, dans ses matières. Trois requêtes. */
export class TeacherFollowUpsQuery {
  static readonly AHEAD = AHEAD
  static readonly BEHIND = BEHIND

  /** schoolId : l'établissement courant (ADR-0094 §4.6) ; today : fixe l'année scolaire (ADR-0041) et les fenêtres d'échéance. */
  async call(input: { teacherId: number; schoolId: number; today?: CalendarDate }): Promise<TeacherFollowUpRow[]> {
    const today = input.today ?? toCalendarDate(systemClock.now())
    const rows = await assignments(input.teacherId, input.schoolId, today)
    if (rows.length === 0) return []
    const presentIn = await presentCounts([...new Set(rows.map(({ classroomId }) => classroomId))])
    const doneFor = await doneCounts(rows.map(({ id }) => id))
    return rows.flatMap(({ id, classroomId, ...row }) => {
      const present = presentIn.get(classroomId) ?? 0
      const done = doneFor.get(id) ?? 0
      const pending = present - done
      return present > 0 && isThisWeek(pending, row.dueOn, today) ? [{ ...row, pending, done, present }] : []
    })
  }
}

/**
 * Sans échéance : tant qu'un élève ne l'a pas fait. À venir (après aujourd'hui) : toujours. Échue, ou échéant aujourd'hui : depuis
 * 14 jours au plus et avec un élève qui ne l'a pas fait. L'échéance est déjà bornée à +AHEAD par la requête.
 */
function isThisWeek(pending: number, dueOn: CalendarDate | null, today: CalendarDate): boolean {
  if (dueOn === null) return pending > 0
  return dueOn > today || (pending > 0 && dueOn >= addDays(today, -BEHIND))
}

/**
 * Les assignations actives des classes actives de l'année où il enseigne dans cet établissement, d'un exercice de l'une de ses
 * matières de cet établissement (ADR-0103) : une matière retirée sort de l'accueil, l'assignation reste.
 */
const assignments = (teacherId: number, schoolId: number, today: CalendarDate) =>
  AssignmentFollowUpQuery.exerciseAssignments()
    .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
    .where("classroom_assignments.status", "=", "active")
    .where((eb) =>
      eb.or([
        eb.between("classroom_assignments.due_on", addDays(today, -BEHIND), addDays(today, AHEAD)),
        eb("classroom_assignments.due_on", "is", null),
      ]),
    )
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", SchoolYear.current(today))
    .where("classrooms.id", "in", db().selectFrom("teacher_classrooms").where("teacher_id", "=", teacherId).select("classroom_id"))
    .where(
      "courses.material_id",
      "in",
      db()
        .selectFrom("teacher_school_materials")
        .where("teacher_id", "=", teacherId)
        .where("school_id", "=", schoolId)
        .select("material_id"),
    )
    .orderBy("classroom_assignments.due_on", (order) => order.asc().nullsLast())
    .orderBy("classrooms.name")
    .orderBy("classroom_assignments.id")
    .select([
      "classroom_assignments.id",
      "classroom_assignments.public_id as publicId",
      "exercises.title as exerciseTitle",
      "classrooms.id as classroomId",
      "classrooms.public_id as classroomPublicId",
      "classrooms.name as classroomName",
      "classroom_assignments.due_on as dueOn",
      "materials.name as materialName",
      "materials.slug as materialSlug",
      "materials.category as materialCategory",
    ])
    .execute()

/** Présent : adhésion non quittée, compte non anonymisé (AssignmentFollowUpQuery.presentStudents, ADR-0072 §4.4). */
async function presentCounts(classroomIds: number[]): Promise<Map<number, number>> {
  const rows = await db()
    .selectFrom("classroom_students")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classroom_students.classroom_id", "in", classroomIds)
    .where("classroom_students.left_at", "is", null)
    .where("users.anonymized_at", "is", null)
    .groupBy("classroom_students.classroom_id")
    .select((eb) => ["classroom_students.classroom_id as id", eb.fn.countAll<number>().as("count")])
    .execute()
  return new Map(rows.map(({ id, count }) => [id, count]))
}

/** Les élèves présents de la classe avec une session terminée rattachée à l'assignation, standard ou de remédiation (ADR-0079 §4.1). */
async function doneCounts(assignmentIds: number[]): Promise<Map<number, number>> {
  const rows = await db()
    .selectFrom("exercise_sessions")
    .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
    .innerJoin("classroom_students", (join) =>
      join
        .onRef("classroom_students.classroom_id", "=", "classroom_assignments.classroom_id")
        .onRef("classroom_students.student_id", "=", "exercise_sessions.student_id")
        .on("classroom_students.left_at", "is", null),
    )
    .innerJoin("users", (join) => join.onRef("users.id", "=", "exercise_sessions.student_id").on("users.anonymized_at", "is", null))
    .where("exercise_sessions.classroom_assignment_id", "in", assignmentIds)
    .where("exercise_sessions.status", "=", "completed")
    .groupBy("classroom_assignments.id")
    .select((eb) => ["classroom_assignments.id", eb.fn.count<number>("exercise_sessions.student_id").distinct().as("count")])
    .execute()
  return new Map(rows.map(({ id, count }) => [id, count]))
}
