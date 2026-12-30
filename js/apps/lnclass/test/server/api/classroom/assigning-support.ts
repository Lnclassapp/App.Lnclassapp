import { type ClassroomAssignmentsTable, type ClassroomsTable, db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { vi } from "vitest"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { assignment, join } from "../../../assessment/queries/support.ts"
import { exerciseWith } from "../../../assessment/repositories/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"

type Id = { id: number }

/** L'heure figée : lundi 5 octobre 2026, 10 h, sauf indication. */
export const clock = (now = "2026-10-05T10:00:00Z"): void => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) })
}

/** Un établissement, une classe, son enseignant, sa matière et une notion publiée du niveau de la classe. */
export async function teaching(classroomName = "6ème 1", materialName = "SVT") {
  const school = await create("schools")
  const level = await create("levels")
  const material = await create("materials", { name: materialName, shortname: materialName, category: "science" })
  const newClassroom = (attributes: Partial<Insertable<ClassroomsTable>> = {}) =>
    create("classrooms", { school_id: school.id, level_id: level.id, series_id: null, ...attributes })
  const classroom = await newClassroom({ name: classroomName })
  const course = await create("courses", { status: "published", level_id: level.id, series_id: null, material_id: material.id })
  const essential = await create("essentials", { status: "published", course_id: course.id })
  const teacher = await teacherOf({ school, materials: [material], classrooms: [classroom] })
  const newExercise = (title: string, count = 0) => exerciseWith({ essential_id: essential.id, title }, count)
  return { school, level, material, classroom, course, essential, teacher, newClassroom, newExercise }
}

export const knowDays = (teacher: Id, classroom: Id, weekdays: number[] = [1, 4]) =>
  new SessionDaysRepository().replace({ teacherId: teacher.id, classroomId: classroom.id, weekdays, at: new Date() })

export const daysOf = async (teacher: Id): Promise<number[]> => {
  const rows = await db()
    .selectFrom("classroom_session_days")
    .select("weekday")
    .where("teacher_id", "=", teacher.id)
    .orderBy("weekday")
    .execute()
  return rows.map(({ weekday }) => weekday)
}

export const assigned = () => db().selectFrom("classroom_assignments").selectAll().orderBy("id").execute()

/** Une assignation déjà faite ; retirée, elle porte son auteur et sa date. */
export const assignTo = (classroom: Id, exercise: Id, attributes: Partial<Insertable<ClassroomAssignmentsTable>> = {}) =>
  assignment(classroom.id, exercise.id, { assignable_type: "Exercise", ...attributes })

export async function studentOf(classroom: Id, first_name: string, last_name: string) {
  const user = await create("users", { first_name, last_name })
  await join(classroom.id, user.id, { primary: true })
  return user
}
