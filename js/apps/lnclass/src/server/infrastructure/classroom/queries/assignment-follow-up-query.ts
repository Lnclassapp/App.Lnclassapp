import { type DB, db, sql } from "@lnclass/db"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { SelectQueryBuilder } from "kysely"

export type Counts = { done: number; late: number; pending: number }
/** publicId : celui de l'élève, le lien vers sa fiche dans la classe (ADR-0097 §4.9). */
export type LateStudent = { publicId: string; displayName: string; doneOn: CalendarDate }
export type PendingStudent = { publicId: string; displayName: string }
/** CA-24 : la note de la première copie (sur 100, dans l'ordre completed_at, id) et la meilleure, de chaque élève qui a rendu. */
export type CopyRow = { publicId: string; displayName: string; firstScore: number; bestScore: number; copiesCount: number }
/** materialShortname : « Maths », la ligne méta du rapport ; assignedOn, doneOn : dates d'Abidjan. */
export type AssignmentFollowUpQueryRow = {
  id: number
  publicId: string
  exercisePublicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  dueOn: CalendarDate | null
  assignedOn: CalendarDate
  counts: Counts
  lateStudents: LateStudent[]
  pendingStudents: PendingStudent[]
  materialShortname: string
  materialSlug: string
  questionCount: number
  copies: CopyRow[]
}

type ClassroomId = number | SelectQueryBuilder<DB, "classrooms", { id: number }>
type Keys = { classroomPublicId: string; publicId: string }

/** Le suivi d'un exercice assigné. À lire après FollowAssignmentPolicy seulement : il nomme des élèves. */
export class AssignmentFollowUpQuery {
  /**
   * Précontrôle enseignant : existence du devoir actif dans la classe et matière, sans lire les élèves ni les copies. Une matière
   * null permet à la policy de refuser un devoir dont la matière ne se lit pas.
   */
  async accessFields(keys: Keys): Promise<{ id: number; materialId: number | null } | null> {
    const row = await activeAssignment(keys)
      .leftJoin("exercises", (join) =>
        join.onRef("exercises.id", "=", "classroom_assignments.assignable_id").on("classroom_assignments.assignable_type", "=", "Exercise"),
      )
      .leftJoin("courses", "courses.id", "exercises.course_id")
      .select(["classroom_assignments.id", "courses.material_id as materialId"])
      .executeTakeFirst()
    return row ?? null
  }

  /** null : assignation inconnue, archivée, d'une autre classe ou matière devenue différente entre les lectures. */
  async call(input: Keys & { materialId?: number | null }): Promise<AssignmentFollowUpQueryRow | null> {
    const scope = AssignmentFollowUpQuery.exerciseAssignments()
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .where("classroom_assignments.public_id", "=", input.publicId)
      .where("classroom_assignments.status", "=", "active")
      .where("classrooms.public_id", "=", input.classroomPublicId)
      .select((eb) => [
        "classroom_assignments.id",
        "classroom_assignments.classroom_id as classroomId",
        "classroom_assignments.public_id as publicId",
        "exercises.public_id as exercisePublicId",
        "exercises.title as exerciseTitle",
        "materials.name as materialName",
        "materials.category as materialCategory",
        "classroom_assignments.due_on as dueOn",
        "classroom_assignments.assigned_at as assignedAt",
        "materials.shortname as materialShortname",
        "materials.slug as materialSlug",
        eb
          .selectFrom("questions")
          .whereRef("questions.exercise_id", "=", "exercises.id")
          .select(eb.fn.countAll<number>().as("count"))
          .$asScalar()
          .$notNull()
          .as("questionCount"),
      ])
    const materialId = input.materialId ?? null
    const row = await (materialId === null ? scope : scope.where("courses.material_id", "=", materialId)).executeTakeFirst()
    if (!row) return null
    const { classroomId, assignedAt, ...fields } = row
    const counts = await AssignmentFollowUpQuery.counts({ classroomId, assignmentIds: [row.id] })
    return {
      ...fields,
      assignedOn: toCalendarDate(assignedAt),
      counts: counts.get(row.id) ?? { done: 0, late: 0, pending: 0 },
      lateStudents: await lateStudents(classroomId, row.id, row.dueOn),
      pendingStudents: await pendingStudents(classroomId, row.id),
      copies: await copies(classroomId, row.id),
    }
  }

  /**
   * assignation => Counts, pour des assignations d'une même classe : deux requêtes, quel que soit leur nombre. Fait : un élève présent
   * avec une session terminée rattachée à l'assignation (ADR-0048), standard ou de remédiation (ADR-0079 §4.1) ; en retard : la date de
   * la première, quel que soit son kind, est postérieure à due_on (le jour même est à l'heure) ; sans échéance, jamais en retard.
   */
  static async counts(input: { classroomId: number; assignmentIds: number[] }): Promise<Map<number, Counts>> {
    const { classroomId, assignmentIds } = input
    if (assignmentIds.length === 0) return new Map()
    const { present } = await AssignmentFollowUpQuery.presentStudents(classroomId)
      .select((eb) => eb.fn.countAll<number>().as("present"))
      .executeTakeFirstOrThrow()
    const rows = await db()
      .selectFrom("classroom_assignments")
      .innerJoin(
        AssignmentFollowUpQuery.firstDone(classroomId, assignmentIds).as("firsts"),
        "firsts.assignment_id",
        "classroom_assignments.id",
      )
      .groupBy("classroom_assignments.id")
      .select((eb) => [
        "classroom_assignments.id",
        eb.fn.countAll<number>().as("done"),
        sql<number>`COUNT(*) FILTER (WHERE firsts.done_on > classroom_assignments.due_on)`.as("late"),
      ])
      .execute()
    const handed = new Map(rows.map((row) => [row.id, row]))
    return new Map(
      assignmentIds.map((id) => {
        const { done, late } = handed.get(id) ?? { done: 0, late: 0 }
        return [id, { done, late, pending: present - done }]
      }),
    )
  }

  /** Présent : adhésion non quittée, compte non anonymisé (ADR-0072 §4.4). L'appelant choisit les colonnes. */
  static presentStudents(classroomId: ClassroomId) {
    return db()
      .selectFrom("classroom_students")
      .innerJoin("users", "users.id", "classroom_students.student_id")
      .where("classroom_students.classroom_id", "=", classroomId)
      .where("classroom_students.left_at", "is", null)
      .where("users.anonymized_at", "is", null)
  }

  /**
   * Une ligne par élève présent et assignation : la date de sa première session rendue, standard ou de remédiation (ADR-0079 §4.1).
   * Index : index_exercise_sessions_on_classroom_assignment_id (le partiel handed_in ne couvre que kind = 'standard').
   */
  static firstDone(classroomId: number, assignmentIds: number[]) {
    return db()
      .selectFrom("exercise_sessions")
      .where("exercise_sessions.classroom_assignment_id", "in", assignmentIds)
      .where("exercise_sessions.status", "=", "completed")
      .where(
        "exercise_sessions.student_id",
        "in",
        AssignmentFollowUpQuery.presentStudents(classroomId).select("classroom_students.student_id"),
      )
      .groupBy(["exercise_sessions.classroom_assignment_id", "exercise_sessions.student_id"])
      .select([
        "exercise_sessions.classroom_assignment_id as assignment_id",
        "exercise_sessions.student_id",
        sql<CalendarDate>`MIN(((exercise_sessions.completed_at AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Abidjan')::date)`.as("done_on"),
      ])
  }

  /** EXERCISE en Ruby : les assignations et leur exercice, son cours et sa matière. ADR-0072 §4.1 : une assignation ne porte qu'un exercice. */
  static exerciseAssignments() {
    return db()
      .selectFrom("classroom_assignments")
      .innerJoin("exercises", (join) =>
        join.onRef("exercises.id", "=", "classroom_assignments.assignable_id").on("classroom_assignments.assignable_type", "=", "Exercise"),
      )
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
  }
}

const activeAssignment = (keys: Keys) =>
  db()
    .selectFrom("classroom_assignments")
    .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
    .where("classroom_assignments.public_id", "=", keys.publicId)
    .where("classroom_assignments.status", "=", "active")
    .where("classrooms.public_id", "=", keys.classroomPublicId)

const displayName = (user: { first_name: string; last_name: string }): string => `${user.first_name} ${user.last_name}`

async function lateStudents(classroomId: number, id: number, dueOn: CalendarDate | null): Promise<LateStudent[]> {
  if (dueOn === null) return []
  const rows = await db()
    .selectFrom("users")
    .innerJoin(AssignmentFollowUpQuery.firstDone(classroomId, [id]).as("firsts"), "firsts.student_id", "users.id")
    .where("firsts.done_on", ">", dueOn)
    .orderBy("users.last_name")
    .orderBy("users.first_name")
    .orderBy("users.id")
    .select(["users.public_id", "users.first_name", "users.last_name", "firsts.done_on"])
    .execute()
  return rows.map((row) => ({ publicId: row.public_id, displayName: displayName(row), doneOn: row.done_on }))
}

/** Une ligne par élève présent qui a rendu au moins une copie ; celles d'un élève parti ou anonymisé ne se lisent pas (ADR-0072 §4.4). */
async function copies(classroomId: number, id: number): Promise<CopyRow[]> {
  const sessions = await db()
    .selectFrom("exercise_sessions")
    .where("classroom_assignment_id", "=", id)
    .where("status", "=", "completed")
    .where("student_id", "in", AssignmentFollowUpQuery.presentStudents(classroomId).select("classroom_students.student_id"))
    .orderBy("completed_at")
    .orderBy("id")
    .select(["student_id", "score_percent"])
    .$narrowType<{ score_percent: number }>()
    .execute()
  const scores = Map.groupBy(sessions, (session) => session.student_id)
  const students = await db()
    .selectFrom("users")
    .where("id", "=", sql<number>`ANY(${[...scores.keys()]}::bigint[])`)
    .orderBy("last_name")
    .orderBy("first_name")
    .orderBy("id")
    .select(["id", "public_id", "first_name", "last_name"])
    .execute()
  return students.map((student) => {
    const percents = (scores.get(student.id) ?? []).map((session) => session.score_percent)
    return {
      publicId: student.public_id,
      displayName: displayName(student),
      firstScore: percents[0] ?? 0,
      bestScore: Math.max(...percents),
      copiesCount: percents.length,
    }
  })
}

/** Présents sans session faite sur l'assignation, une session seulement commencée comprise (ADR-0079 §4.8). */
async function pendingStudents(classroomId: number, id: number): Promise<PendingStudent[]> {
  const rows = await db()
    .selectFrom("users")
    .leftJoin(AssignmentFollowUpQuery.firstDone(classroomId, [id]).as("firsts"), "firsts.student_id", "users.id")
    .where("users.id", "in", AssignmentFollowUpQuery.presentStudents(classroomId).select("classroom_students.student_id"))
    .where("firsts.student_id", "is", null)
    .orderBy("users.last_name")
    .orderBy("users.first_name")
    .orderBy("users.id")
    .select(["users.public_id", "users.first_name", "users.last_name"])
    .execute()
  return rows.map((row) => ({ publicId: row.public_id, displayName: displayName(row) }))
}
