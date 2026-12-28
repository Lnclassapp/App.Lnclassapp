import { databaseTransaction } from "@lnclass/db"
import { SubmitAttemptPolicy } from "@lnclass/domain/assessment/policies/submit-attempt-policy"
import { OpenHint } from "@lnclass/domain/assessment/use-cases/open-hint"
import { hintBody, type OpenedHintModel } from "#contracts/assessment/hints.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { SessionPlayQuery } from "#server/infrastructure/assessment/queries/session-play-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"

const NO_QUESTION = 0

export default (router: Router): void => {
  // Tous les refus sont le même 404 : un numéro inconnu passe par le use case, qui juge la copie d'abord.
  router.post("/api/exercise_sessions/:public_id/hints", roles("student"), async (c) => {
    const publicId = c.req.param("public_id")
    const number = Number((await readJson(c, hintBody)).number)
    const copy = await new SessionPlayQuery().copy({ publicId })
    const result = await new OpenHint({
      sessions: new ExerciseSessionRepository(),
      exercises: new ExerciseRepository(),
      policy: new SubmitAttemptPolicy(),
      transaction: databaseTransaction,
    }).call({
      actor: c.var.actor,
      publicId,
      questionId: copy?.questions.find((question) => question.number === number)?.id ?? NO_QUESTION,
    })
    return sendResult(c, result, ({ hint }) => c.json<OpenedHintModel>({ number, hint }))
  })
}
