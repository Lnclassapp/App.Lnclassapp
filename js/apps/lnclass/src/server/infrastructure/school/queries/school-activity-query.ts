import { db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"

/**
 * Les champs sans objet pour un type valent null. Un enseignant anonymisé ne livre ni son genre ni son nom ; d'un élève, seuls le prénom
 * et l'initiale du nom sortent.
 */
export type SchoolActivityEvent = {
  kind: "assignment" | "student_joined" | "teacher_joined"
  at: Date
  teacherGender: string | null
  teacherLastName: string | null
  teacherAnonymized: boolean | null
  studentFirstName: string | null
  studentLastInitial: string | null
  exerciseTitle: string | null
  classroomName: string | null
  classroomPublicId: string | null
}

type Window = { from: Date; to: Date }

const LIMIT = 10
const WINDOW_MS = 30 * 86_400_000
const BLANK = {
  teacherGender: null,
  teacherLastName: null,
  teacherAnonymized: null,
  studentFirstName: null,
  studentLastInitial: null,
  exerciseTitle: null,
  classroomName: null,
  classroomPublicId: null,
}

/** L'activité récente de l'établissement : devoirs donnés, élèves et enseignants arrivés. */
export class SchoolActivityQuery {
  static readonly LIMIT = LIMIT
  static readonly WINDOW_MS = WINDOW_MS

  /**
   * schoolId vient toujours du compte de la direction (ADR-0065). Une requête par type, chacune réduite à ses 10 plus récents, puis la
   * fusion : les 10 plus récents de tous, du plus récent au plus ancien.
   */
  async call(input: { schoolId: number; now: Date; schoolYear?: string }): Promise<SchoolActivityEvent[]> {
    const { schoolId, now, schoolYear = SchoolYear.current(toCalendarDate(now)) } = input
    const window = { from: new Date(now.getTime() - WINDOW_MS), to: now }
    const events = [
      ...(await assignments(schoolId, schoolYear, window)),
      ...(await studentsJoined(schoolId, schoolYear, window)),
      ...(await teachersJoined(schoolId, window)),
    ]
    return events.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LIMIT)
  }
}

/** Un devoir reste donné même archivé (retrait de son enseignant) : comme les chiffres de StudentWorkQuery. */
async function assignments(schoolId: number, schoolYear: string, { from, to }: Window): Promise<SchoolActivityEvent[]> {
  const rows = await db()
    .selectFrom("classroom_assignments")
    .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
    .innerJoin("users", "users.id", "classroom_assignments.assigned_by_id")
    .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .where("classrooms.status", "=", "active")
    .where("classroom_assignments.assignable_type", "=", "Exercise")
    .where("classroom_assignments.assigned_at", ">=", from)
    .where("classroom_assignments.assigned_at", "<=", to)
    .orderBy("classroom_assignments.assigned_at", "desc")
    .orderBy("classroom_assignments.id", "desc")
    .limit(LIMIT)
    .select(["classroom_assignments.assigned_at as at", "users.gender", "users.last_name", "users.anonymized_at"])
    .select(["exercises.title as exerciseTitle", "classrooms.name as classroomName", "classrooms.public_id as classroomPublicId"])
    .execute()
  return rows.map(({ gender, last_name, anonymized_at, ...row }) => ({
    ...BLANK,
    ...row,
    kind: "assignment",
    ...(anonymized_at ? { teacherAnonymized: true } : { teacherGender: gender, teacherLastName: last_name, teacherAnonymized: false }),
  }))
}

/** Un élève anonymisé disparaît de l'activité. */
async function studentsJoined(schoolId: number, schoolYear: string, { from, to }: Window): Promise<SchoolActivityEvent[]> {
  const rows = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("users", "users.id", "classroom_students.student_id")
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.school_year", "=", schoolYear)
    .where("classrooms.status", "=", "active")
    .where("classroom_students.joined_at", ">=", from)
    .where("classroom_students.joined_at", "<=", to)
    .where("users.anonymized_at", "is", null)
    .orderBy("classroom_students.joined_at", "desc")
    .orderBy("classroom_students.id", "desc")
    .limit(LIMIT)
    .select(["classroom_students.joined_at as at", "users.first_name as studentFirstName", "users.last_name"])
    .select(["classrooms.name as classroomName", "classrooms.public_id as classroomPublicId"])
    .execute()
  return rows.map(({ last_name, ...row }) => ({
    ...BLANK,
    ...row,
    kind: "student_joined",
    studentLastInitial: ([...last_name][0] ?? "").toUpperCase(),
  }))
}

/** Un enseignant en attente n'a pas de rattachement (ADR-0063), un enseignant anonymisé disparaît. */
async function teachersJoined(schoolId: number, { from, to }: Window): Promise<SchoolActivityEvent[]> {
  const rows = await db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .where("teacher_schools.school_id", "=", schoolId)
    .where("teacher_schools.created_at", ">=", from)
    .where("teacher_schools.created_at", "<=", to)
    .where("users.anonymized_at", "is", null)
    .orderBy("teacher_schools.created_at", "desc")
    .orderBy("teacher_schools.id", "desc")
    .limit(LIMIT)
    .select(["teacher_schools.created_at as at", "users.gender as teacherGender", "users.last_name as teacherLastName"])
    .execute()
  return rows.map((row) => ({ ...BLANK, ...row, kind: "teacher_joined", teacherAnonymized: false }))
}
