import { create, inRollback } from "@lnclass/db/testing"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { describe, expect, it } from "vitest"
import { StudentSheetResultsQuery } from "#server/infrastructure/assessment/queries/student-sheet-results-query.ts"
import { assignment, attempt, database, done, exerciseWith, session, student, treated } from "./support.ts"

database()

async function setup() {
  const classroom = await create("classrooms")
  const awa = await student(classroom.id)
  const [exercise, other] = [await exerciseWith(), await exerciseWith()]
  const call = (duePublicIds?: string[], exercisePublicIds = [exercise.public_id, other.public_id]) =>
    new StudentSheetResultsQuery().call({ studentId: awa.id, exercisePublicIds, ...(duePublicIds ? { duePublicIds } : {}) })
  return { classroom, awa, exercise, other, call }
}

describe("StudentSheetResultsQuery", () => {
  it(
    "la meilleure copie traitée donne la médaille, la note et la page de résultat ; le diamant compte avec l'or",
    inRollback(async () => {
      const { awa, exercise, other, call } = await setup()
      expect(await call([], [])).toEqual(StudentSheetResultsQuery.EMPTY)
      await treated(awa.id, exercise.id, 60)
      const best = await treated(awa.id, exercise.id, 75)
      await treated(awa.id, exercise.id, 70)
      const perfect = await treated(awa.id, other.id, 100)

      expect((await call()).done).toEqual(
        new Map([
          [exercise.public_id, { sessionPublicId: best.public_id, tier: "silver", gradeOn20: 15 }],
          [other.public_id, { sessionPublicId: perfect.public_id, tier: "gold", gradeOn20: 20 }],
        ]),
      )
    }),
  )

  it(
    "une copie presque vide est faite sans médaille ; celle qui en gagne une passe devant, même moins bien notée",
    inRollback(async () => {
      const { awa, call } = await setup()
      const exercise = await exerciseWith({}, 5)
      const read = async () => (await call([], [exercise.public_id])).done.get(exercise.public_id)
      const sparse = await treated(awa.id, exercise.id, 20)
      expect(await read()).toMatchObject({ sessionPublicId: sparse.public_id, tier: null })

      const half = await done(awa.id, exercise.id, 10)
      for (const question of exercise.questions.slice(0, 3)) await attempt(half, { questionId: question.id })
      expect(await read()).toMatchObject({ sessionPublicId: half.public_id, tier: "bronze" })
    }),
  )

  it(
    "ni copie vide, ni copie en cours, ni copie d'un autre élève",
    inRollback(async () => {
      const { classroom, awa, exercise, other, call } = await setup()
      await done(awa.id, exercise.id, 90)
      await session(awa.id, other.id)
      await treated((await student(classroom.id)).id, exercise.id, 100)

      expect(await call()).toEqual(StudentSheetResultsQuery.EMPTY)
    }),
  )

  it(
    "l'échéance du devoir de la classe de l'élève, null sans date ; ni autre classe, ni exercice non demandé",
    inRollback(async () => {
      const { classroom, exercise, other, call } = await setup()
      const today = toCalendarDate(new Date())
      await assignment(classroom.id, exercise.id, { due_on: addDays(today, 2) })
      await assignment(classroom.id, other.id)
      await assignment((await create("classrooms")).id, exercise.id, { due_on: addDays(today, 1) })

      expect((await call([exercise.public_id, other.public_id])).due).toEqual(
        new Map<string, string | null>([
          [exercise.public_id, addDays(today, 2)],
          [other.public_id, null],
        ]),
      )
      expect((await call([exercise.public_id])).due).toEqual(new Map([[exercise.public_id, addDays(today, 2)]]))
    }),
  )
})
