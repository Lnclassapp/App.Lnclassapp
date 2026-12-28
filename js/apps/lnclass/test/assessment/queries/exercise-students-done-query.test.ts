import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ExerciseStudentsDoneQuery } from "#server/infrastructure/assessment/queries/exercise-students-done-query.ts"
import { attempt, database, done, exerciseWith, queriesOf, session, student, treated } from "./support.ts"

database()

describe("ExerciseStudentsDoneQuery", () => {
  it(
    "deux copies du même élève comptent une fois ; ni copie en cours, ni copie vide ; une lecture groupée",
    inRollback(async () => {
      const [exercise, other, nobody] = [await exerciseWith(), await exerciseWith(), await exerciseWith()]
      const call = (exercisePublicIds: string[]) => new ExerciseStudentsDoneQuery().call({ exercisePublicIds })
      const first = await student()
      await treated(first.id, exercise.id, 40)
      await treated(first.id, exercise.id, 90)
      await treated((await student()).id, exercise.id, 80)
      await treated(first.id, other.id, 80)
      await attempt(await session((await student()).id, nobody.id))
      await done((await student()).id, nobody.id, 90)

      const { result, statements } = await queriesOf(() => call([exercise.public_id, other.public_id, nobody.public_id]))
      expect(result).toEqual(
        new Map([
          [exercise.public_id, 2],
          [other.public_id, 1],
        ]),
      )
      expect(statements).toHaveLength(1)
      expect(await call([])).toEqual(new Map())
    }),
  )
})
