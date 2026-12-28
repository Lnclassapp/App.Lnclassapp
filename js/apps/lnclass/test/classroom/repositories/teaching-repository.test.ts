import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { at, createAssignment, createExercise, createTeacher, type UserRow } from "./support.ts"

const DUE = "2026-10-02"
const repository = new TeachingRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const setDays = (teacher: UserRow, classroom: { id: number }, weekdays: number[]) =>
  new SessionDaysRepository().replace({ teacherId: teacher.id, classroomId: classroom.id, weekdays, at })
const classroomIds = (teacher: UserRow, schoolId?: number) =>
  repository.classroomIdsFor({ teacherId: teacher.id, ...(schoolId === undefined ? {} : { schoolId }) })
const assignments = () => db().selectFrom("classroom_assignments").select(["id", "due_on", "status"]).execute()
const sessionDays = async () => {
  const rows = await db().selectFrom("classroom_session_days").selectAll().orderBy("teacher_id").orderBy("classroom_id").execute()
  return rows.map((row) => [row.teacher_id, row.classroom_id, row.weekday])
}

it(
  "déclare une classe une seule fois",
  inRollback(async () => {
    const [teacher, classroom] = [await createTeacher(), await create("classrooms")]
    const declare = () => repository.declare({ teacherId: teacher.id, classroomId: classroom.id, at })
    expect([await declare(), await declare()]).toEqual(["created", "already"])
    expect(await classroomIds(teacher)).toEqual([classroom.id])
  }),
)

it(
  "withdraw retire la déclaration et ses jours de séance, ceux-là seuls ; le devoir et son échéance restent",
  inRollback(async () => {
    const [first, second] = [await create("classrooms"), await create("classrooms")]
    const teacher = await createTeacher(second, first)
    const colleague = await createTeacher(first)
    const { id } = await createAssignment(first, await createExercise(), teacher, { due_on: DUE })
    await setDays(teacher, first, [1, 4])
    await setDays(teacher, second, [2])
    await setDays(colleague, first, [3])

    expect(await classroomIds(teacher)).toEqual([first.id, second.id])
    await repository.withdraw({ teacherId: teacher.id, classroomId: first.id })
    expect(await classroomIds(teacher)).toEqual([second.id])
    expect(await sessionDays()).toEqual([
      [teacher.id, second.id, 2],
      [colleague.id, first.id, 3],
    ])
    expect(await assignments()).toEqual([{ id, due_on: DUE, status: "active" }])
  }),
)

it(
  "withdrawAllInSchool retire ses classes de cet établissement, toutes années, et leurs jours (ADR-0071 §4.5)",
  inRollback(async () => {
    const first = await create("classrooms")
    const schoolId = first.school_id
    const second = await create("classrooms", { school_id: schoolId, school_year: "2025-2026" })
    const elsewhere = await create("classrooms")
    const teacher = await createTeacher(first, second, elsewhere)
    const colleague = await createTeacher(first)
    const { id } = await createAssignment(first, await createExercise(), teacher, { due_on: DUE })
    for (const classroom of [first, second, elsewhere]) await setDays(teacher, classroom, [1])
    await setDays(colleague, first, [5])

    expect(await classroomIds(teacher, schoolId)).toEqual([first.id, second.id])
    expect(await repository.withdrawAllInSchool({ teacherId: teacher.id, schoolId })).toBe(2)
    expect(await classroomIds(teacher)).toEqual([elsewhere.id])
    expect(await classroomIds(colleague)).toEqual([first.id])
    expect(await sessionDays()).toEqual([
      [teacher.id, elsewhere.id, 1],
      [colleague.id, first.id, 5],
    ])
    expect(await assignments()).toEqual([{ id, due_on: DUE, status: "active" }])
    expect(await repository.withdrawAllInSchool({ teacherId: teacher.id, schoolId })).toBe(0)
  }),
)
