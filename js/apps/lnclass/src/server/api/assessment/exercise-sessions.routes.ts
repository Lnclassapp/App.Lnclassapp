import { databaseTransaction } from "@lnclass/db"
import { ReadSessionPolicy } from "@lnclass/domain/assessment/policies/read-session-policy"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import { StartExerciseSession } from "@lnclass/domain/assessment/use-cases/start-exercise-session"
import type { Figure } from "@lnclass/domain/catalog/entities/figure"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type CopyModel, type FigureModel, startSessionBody } from "#contracts/assessment/exercise-sessions.ts"
import { t } from "#i18n/server.ts"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { forbidden, notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { isSubscriptionRequired, redirectSubscriptionRequired } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { SessionPlayQuery } from "#server/infrastructure/assessment/queries/session-play-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { playQuestion } from "./play-question.ts"

const figureModel = ({ kind, params, controls, description }: Figure): FigureModel => ({ kind, params, controls, description })

export default (router: Router): void => {
  // « Commencer », « Reprendre » ou « Recommencer » (restart « true »).
  router.post("/api/exercises/:exercise_public_id/sessions", roles("student"), async (c) => {
    const exercisePublicId = c.req.param("exercise_public_id")
    const refusal = await refuseOutOfLevel(c, { exercisePublicId })
    if (refusal) return refusal

    const { restart } = await readJson(c, startSessionBody)
    const result = await new StartExerciseSession({
      exercises: new ExerciseRepository(),
      sessions: new ExerciseSessionRepository(),
      gaps: new KnowledgeGapRepository(),
      memberships: new MembershipRepository(),
      assignments: new AssignmentRepository(),
      policy: new StartSessionPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
      access: new StudentAccessQuery(),
      eventLog: new EventLogRepository(),
    }).call({ actor: c.var.actor, exercisePublicId, restart: restart === "true" })

    const exercisePath = `/exercises/${exercisePublicId}`
    // ADR-0115 : la page de l'exercice dit seule l'heure de reprise, pas de message en double.
    if (!result.ok && result.errors.base?.includes("paused")) return redirectTo(c, exercisePath)
    if (!result.ok && isSubscriptionRequired(result)) return redirectSubscriptionRequired(c, { returnTo: exercisePath })
    return sendResult(c, result, (session) => redirectTo(c, `/sessions/${session.publicId}`))
  })

  router.get("/api/sessions/:public_id", roles("student"), async (c) => {
    const publicId = c.req.param("public_id")
    const play = await new SessionPlayQuery().copy({ publicId })
    if (!play || play.studentId === null) return notFound(c)
    if (!new ReadSessionPolicy().call({ actor: c.var.actor, session: { studentId: play.studentId } }).ok) return forbidden(c)
    // Une session ouverte avant la règle de niveau (UDR-0013) ne se joue plus hors niveau.
    const refusal = await refuseOutOfLevel(c, { exercisePublicId: play.exercisePublicId })
    if (refusal) return refusal
    if (play.isCompleted) return redirectTo(c, `/sessions/${publicId}/result`)
    // Abandonnée par « Recommencer » : elle ne se remplit plus.
    if (!play.isStarted)
      return redirectTo(c, `/exercises/${play.exercisePublicId}`, { alert: t("assessment.exercise_sessions.show.abandoned") })

    return c.json<CopyModel>({
      sessionPublicId: publicId,
      exercisePublicId: play.exercisePublicId,
      exerciseTitle: play.exerciseTitle,
      statement: play.statement ?? "",
      statementBlocks: Array.isArray(play.statementBlocks) ? play.statementBlocks : [],
      figure: play.figure && figureModel(play.figure),
      questions: play.questions.map((question) => ({ ...playQuestion(question), hasHint: question.hasHint, hint: question.hint })),
    })
  })
}
