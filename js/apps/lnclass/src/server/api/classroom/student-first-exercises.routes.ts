import type { FirstExerciseModel } from "#contracts/classroom/student-first-exercises.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { markFirstExerciseDone } from "#server/http/visit-session.ts"
import { ActivationQuery, type ActivationQueryRow } from "#server/infrastructure/classroom/queries/activation-query.ts"
import { StudentHomeQuery } from "#server/infrastructure/classroom/queries/student-home-query.ts"

export default (router: Router): void => {
  router.get("/api/students/first-exercise", roles("student"), async (c) => {
    const studentId = c.var.actor.userId
    const activation = new ActivationQuery()
    if (await activation.submittedCopy({ studentId })) {
      markFirstExerciseDone(c)
      return c.json<FirstExerciseModel>({ exercise: null })
    }

    // Aucun exercice à proposer : rien, sans drapeau (un exercice peut venir).
    const home = await new StudentHomeQuery().call({ studentId })
    const exercise = home && (await activation.call({ studentId, home }))
    return c.json<FirstExerciseModel>({ exercise: exercise && firstExercise(exercise) })
  })
}

const firstExercise = (row: ActivationQueryRow): FirstExerciseModel["exercise"] => ({
  kind: row.kind,
  exercisePublicId: row.exercisePublicId,
  title: row.title,
  lessonName: row.lessonName,
  materialName: row.materialName,
  sessionPublicId: row.sessionPublicId,
  resumeNumber: row.resumeNumber,
  assigned: row.assigned,
})
