import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { TeacherGuidanceReadRepository } from "#server/infrastructure/classroom/repositories/teacher-guidance-read-repository.ts"
import { type ClassroomRow, createAssignment, createCourse, createExercise, createStudent, createTeacher, type UserRow } from "./support.ts"

const today = "2026-12-09"
const repository = new TeacherGuidanceReadRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type Scope = { teacherId: number; schoolId: number; today: string }
const scenario = (run: (scope: Scope, world: { classroom: ClassroomRow; teacher: UserRow; materialId: number }) => Promise<void>) =>
  inRollback(async () => {
    const material = await create("materials", { name: "SVT", category: "science" })
    const classroom = await create("classrooms", { name: "Tle D 1", school_year: "2026-2027" })
    const teacher = await createTeacher(classroom)
    await create("teacher_schools", { teacher_id: teacher.id, school_id: classroom.school_id })
    await create("teacher_school_materials", { teacher_id: teacher.id, school_id: classroom.school_id, material_id: material.id })
    await createStudent(classroom)
    await run({ teacherId: teacher.id, schoolId: classroom.school_id, today }, { classroom, teacher, materialId: material.id })
  })

it(
  "aujourd'hui : les gestes du domaine, à partir des faits lus",
  scenario(async (scope, { classroom, teacher, materialId }) => {
    const exercise = await createExercise({ course_id: (await createCourse({ material_id: materialId })).id })
    await createAssignment(classroom, exercise, teacher, { due_on: "2026-12-08", assigned_at: new Date("2026-12-06T00:00:00Z") })
    const gestures = await repository.today(scope)
    expect(gestures).toHaveLength(1)
    expect(gestures[0]).toMatchObject({ kind: "chase", classroomName: "Tle D 1", count: 1 })
  }),
)

it(
  "aujourd'hui : aucun geste pour un enseignant qui n'a rien à faire",
  scenario(async (scope) => {
    expect(await repository.today(scope)).toEqual([])
  }),
)

it(
  "démarrage : les faits des quatre étapes",
  scenario(async (scope) => {
    expect(await repository.gettingStarted(scope)).toMatchObject({ classrooms: 1, students: 1, firstAssignment: false })
  }),
)
