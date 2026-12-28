import { type ClassroomsTable, type CoursesTable, db, type EssentialsTable, type ExercisesTable, type UsersTable } from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import type { Insertable, Selectable } from "kysely"

export type ClassroomRow = Selectable<ClassroomsTable>
export type UserRow = Selectable<UsersTable>
export type ExerciseRow = Selectable<ExercisesTable>

const DAY = 86_400_000
export const at = new Date("2026-09-25T10:00:00.000Z")
export const later = (days: number, hours = 0): Date => new Date(at.getTime() + days * DAY + hours * 3_600_000)

export const published = { status: "published", published_at: at }

export async function join(classroom: { id: number }, student: { id: number }): Promise<void> {
  await create("classroom_students", { classroom_id: classroom.id, student_id: student.id, primary: true, joined_at: at })
}

export async function createStudent(classroom?: { id: number }): Promise<UserRow> {
  const student = await create("users")
  if (classroom) await join(classroom, student)
  return student
}

export async function createTeacher(...classrooms: { id: number }[]): Promise<UserRow> {
  const teacher = await create("users", { role: "teacher" })
  for (const classroom of classrooms) await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
  return teacher
}

export const createCourse = (attributes: Partial<Insertable<CoursesTable>> = {}) => create("courses", { ...published, ...attributes })
export const createEssential = (attributes: Partial<Insertable<EssentialsTable>> = {}) =>
  create("essentials", { ...published, position: nextNumber(), ...attributes })

/** Un exercice publié d'une notion publiée, comme la fabrique de Rails. */
export async function createExercise(attributes: Partial<Insertable<ExercisesTable>> = {}): Promise<ExerciseRow> {
  const courseId = attributes.course_id ?? (await createCourse()).id
  const essentialId = "essential_id" in attributes ? attributes.essential_id : (await createEssential({ course_id: courseId })).id
  return create("exercises", { ...published, position: nextNumber(), ...attributes, course_id: courseId, essential_id: essentialId })
}

export async function createAssignment(
  classroom: { id: number },
  exercise: { id: number },
  teacher: { id: number },
  attributes: { status?: "active" | "archived"; due_on?: string; assigned_at?: Date } = {},
) {
  const archived = attributes.status === "archived" ? { archived_at: at, archived_by_id: teacher.id } : {}
  return create("classroom_assignments", {
    classroom_id: classroom.id,
    assignable_type: "Exercise",
    assignable_id: exercise.id,
    assigned_by_id: teacher.id,
    assigned_at: at,
    ...archived,
    ...attributes,
  })
}

export const countOf = async (table: Parameters<typeof create>[0]): Promise<number> => {
  const row = await db()
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  return Number(row.count)
}

export const classroomRow = (id: number): Promise<ClassroomRow> =>
  db().selectFrom("classrooms").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
