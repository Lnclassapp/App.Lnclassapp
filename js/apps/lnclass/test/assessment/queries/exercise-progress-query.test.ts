import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ExerciseProgressQuery } from "#server/infrastructure/assessment/queries/exercise-progress-query.ts"
import { badge, database, done, exerciseWith, session, student } from "./support.ts"

database()

describe("ExerciseProgressQuery", () => {
  it(
    "un élève qui n'a jamais ouvert l'exercice ; puis la maîtrise suit les seuils (ADR-0033)",
    inRollback(async () => {
      const [awa, exercise] = [await student(), await exerciseWith()]
      const progress = () => new ExerciseProgressQuery().call({ studentId: awa.id, exerciseId: exercise.id })
      const nothing = {
        badgeLevel: null,
        bestScorePercent: null,
        mastery: null,
        completedCount: 0,
        startedSessionPublicId: null,
        resumeNumber: null,
      }
      expect(await progress()).toEqual(nothing)

      await done(awa.id, exercise.id, 50)
      expect(await progress()).toEqual({ ...nothing, bestScorePercent: 50, mastery: "fragile", completedCount: 1 })
    }),
  )

  it(
    "meilleur score, maîtrise et nombre des sessions terminées ; médaille ; session en cours",
    inRollback(async () => {
      const [awa, other, exercise] = [await student(), await student(), await exerciseWith()]
      await done(awa.id, exercise.id, 40)
      await badge(await done(awa.id, exercise.id, 85), "gold")
      await session(awa.id, exercise.id, { status: "abandoned" })
      const started = await session(awa.id, exercise.id, { answered_count: 1 })
      await done(other.id, exercise.id, 100)
      await session(other.id, exercise.id)
      await badge(await done(awa.id, (await exerciseWith()).id, 100), "diamond")

      expect(await new ExerciseProgressQuery().call({ studentId: awa.id, exerciseId: exercise.id })).toEqual({
        badgeLevel: "gold",
        bestScorePercent: 85,
        mastery: "acquired",
        completedCount: 2,
        startedSessionPublicId: started.public_id,
        resumeNumber: 2,
      })
    }),
  )
})
