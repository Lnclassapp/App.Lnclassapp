import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ClassExerciseSuccessQuery } from "#server/infrastructure/assessment/queries/class-exercise-success-query.ts"
import { database, done, exerciseWith, leave, publishedEssential, queriesOf, session, student } from "./support.ts"

database()

async function setup() {
  const essential = await publishedEssential()
  const first = await exerciseWith({ essential_id: essential.id }, 1)
  const second = await exerciseWith({ essential_id: essential.id }, 1)
  const classroom = await create("classrooms")
  const [awa, koffi] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
  const call = (exerciseIds = [first.public_id, second.public_id], classroomPublicId = classroom.public_id) =>
    new ClassExerciseSuccessQuery().call({ classroomPublicId, exerciseIds })
  return { classroom, first, second, awa, koffi, call }
}

describe("ClassExerciseSuccessQuery", () => {
  it(
    "la meilleure copie de chaque élève, sur les élèves présents de la classe (CA-5)",
    inRollback(async () => {
      const { first, awa, koffi, call } = await setup()
      await done(awa.id, first.id, 70)
      await done(awa.id, first.id, 40)
      await done(koffi.id, first.id, 30)

      expect((await call()).get(first.public_id)).toMatchObject({ presentCount: 3, doneCount: 2, passedCount: 1, isDone: true })
    }),
  )

  it(
    "un exercice que personne n'a fini n'est pas fait, même commencé (CA-6)",
    inRollback(async () => {
      const { second, awa, call } = await setup()
      await session(awa.id, second.id)

      expect((await call()).get(second.public_id)).toMatchObject({ presentCount: 3, isDone: false })
    }),
  )

  it(
    "ni la copie d'un élève parti, ni celle d'une autre classe",
    inRollback(async () => {
      const { classroom, first, call } = await setup()
      const gone = await student(classroom.id)
      await leave(gone.id)
      await done(gone.id, first.id, 90)
      await done((await student((await create("classrooms")).id)).id, first.id, 90)

      expect((await call()).get(first.public_id)).toMatchObject({ presentCount: 3, passedCount: 0, isDone: false })
    }),
  )

  it(
    "trois requêtes au plus pour la feuille ; sans exercice ou pour une classe inconnue, rien",
    inRollback(async () => {
      const { first, awa, call } = await setup()
      await done(awa.id, first.id, 80)

      const { result, statements } = await queriesOf(() => call())
      expect(result.size).toBe(2)
      expect(statements.length).toBeLessThanOrEqual(3)
      expect(await call([])).toEqual(new Map())
      expect(await call([first.public_id], "inconnue")).toEqual(new Map())
    }),
  )
})
