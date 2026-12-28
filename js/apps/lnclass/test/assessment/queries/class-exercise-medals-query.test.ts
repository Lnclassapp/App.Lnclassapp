import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ClassExerciseMedalsQuery } from "#server/infrastructure/assessment/queries/class-exercise-medals-query.ts"
import { assignment, database, done, exerciseWith, leave, student, treated, update } from "./support.ts"

database()

async function setup() {
  const [classroom, other] = [await create("classrooms"), await create("classrooms")]
  const exercise = await exerciseWith()
  const given = await assignment(classroom.id, exercise.id)
  const elsewhere = await assignment(other.id, exercise.id)
  const call = (exerciseIds = [exercise.public_id], classroomPublicId = classroom.public_id) =>
    new ClassExerciseMedalsQuery().call({ classroomPublicId, exerciseIds })
  const copy = async (studentId: number, score: number, assignmentId = given.id) =>
    treated(studentId, exercise.id, score, { classroom_assignment_id: assignmentId })
  return { classroom, other, exercise, given, elsewhere, call, copy }
}

describe("ClassExerciseMedalsQuery", () => {
  it(
    "compte les élèves présents par médaille, le sans-faute avec l'or",
    inRollback(async () => {
      const { classroom, exercise, call, copy } = await setup()
      for (const score of [100, 85, 72, 55]) await copy((await student(classroom.id)).id, score)

      expect(await call()).toEqual(new Map([[exercise.public_id, { gold: 2, silver: 1, bronze: 1 }]]))
    }),
  )

  it(
    "ignore une autre classe, un élève parti et un exercice non assigné",
    inRollback(async () => {
      const { classroom, other, exercise, elsewhere, call, copy } = await setup()
      const gone = await student(classroom.id)
      await copy(gone.id, 90)
      await leave(gone.id)
      await copy((await student(other.id)).id, 90, elsewhere.id)
      const free = await exerciseWith()
      await done((await student(classroom.id)).id, free.id, 90)

      expect(await call([exercise.public_id, free.public_id])).toEqual(new Map([[exercise.public_id, { gold: 0, silver: 0, bronze: 0 }]]))
    }),
  )

  it(
    "un devoir retiré ne compte pas ; classe inconnue ou aucun exercice : rien",
    inRollback(async () => {
      const { classroom, exercise, given, call, copy } = await setup()
      await copy((await student(classroom.id)).id, 90)
      expect(await call([exercise.public_id], "inconnue")).toEqual(new Map())
      expect(await call([])).toEqual(new Map())

      await update("classroom_assignments", given.id, { status: "archived", archived_at: new Date() })
      expect(await call()).toEqual(new Map())
    }),
  )
})
