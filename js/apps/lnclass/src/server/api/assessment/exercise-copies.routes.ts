import { databaseTransaction } from "@lnclass/db"
import { AttemptInput } from "@lnclass/domain/assessment/dtos/attempt-input"
import { CopyInput } from "@lnclass/domain/assessment/dtos/copy-input"
import { SubmitAttemptPolicy } from "@lnclass/domain/assessment/policies/submit-attempt-policy"
import { CloseExerciseSession } from "@lnclass/domain/assessment/use-cases/close-exercise-session"
import { SubmitExerciseCopy } from "@lnclass/domain/assessment/use-cases/submit-exercise-copy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ErrorEntry } from "@lnclass/domain/shared/errors"
import type { Failure } from "@lnclass/domain/shared/result"
import { copyBody } from "#contracts/assessment/exercise-copies.ts"
import { t } from "#i18n/server.ts"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import type { FormErrors } from "#server/http/errors.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ExerciseDetailQuery } from "#server/infrastructure/assessment/queries/exercise-detail-query.ts"
import { type SessionPlayCopy, SessionPlayQuery } from "#server/infrastructure/assessment/queries/session-play-query.ts"
import { BadgeRepository } from "#server/infrastructure/assessment/repositories/badge-repository.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { enqueue } from "#server/jobs/runner.ts"

const ATTRIBUTES = "activemodel.errors.models.dtos/assessment/attempt_input.attributes"
/** Une clé que CopyInput refuse : la copie entière ne se lit pas. */
const UNREADABLE = "inconnue"

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * Ce que l'élève a posté, champ par champ : ni plus de quatre champs par question, ni autre clé que celles que la saisie lit.
 * L'écran poste le numéro de la question ; son identifiant se retrouve ici et ne sort jamais.
 */
function postedAnswers(posted: unknown, play: SessionPlayCopy): Record<string, unknown> {
  if (!isRecord(posted)) return {}
  const ids = new Map(play.questions.map(({ number, id }) => [String(number), String(id)]))
  return Object.fromEntries(
    Object.entries(posted).map(([number, fields]) => [
      ids.get(number) ?? `${UNREADABLE}-${number}`,
      isRecord(fields) ? Object.fromEntries(CopyInput.FIELDS.filter((name) => name in fields).map((name) => [name, fields[name]])) : {},
    ]),
  )
}

/** Les messages par numéro de question ; « base » pour une copie qui ne se lit pas. */
function copyErrors({ errors }: Failure): FormErrors {
  const messages: FormErrors = {}
  for (const [key, entries] of Object.entries(errors)) {
    const [number = "", attribute] = key.split(".")
    if (!attribute) return { base: [t("errors.codes.invalid")] }
    messages[number] = [...new Set([...(messages[number] ?? []), ...entries.map((entry) => message(attribute, entry))])]
  }
  return messages
}
const message = (attribute: string, entry: ErrorEntry): string =>
  t(`${ATTRIBUTES}.${attribute}.${typeof entry === "string" ? entry : entry.code}`, { count: AttemptInput.RESPONSE_TEXT_MAX })

/**
 * Exercice archivé : retour à la leçon. Copie abandonnée (« Recommencer » dans un autre onglet) : retour à l'exercice.
 * Double envoi (l'autre requête a rendu la copie la première, B-038) : la copie est rendue, on va à son résultat.
 */
async function leaveCopy(c: AppContext, { errors }: Failure, { sessionPublicId, exercisePublicId }: SessionPlayCopy): Promise<Response> {
  const reasons = errors.base ?? []
  if (reasons.includes("already_answered")) return redirectTo(c, `/sessions/${sessionPublicId}/result`)
  const abandoned = { alert: t("assessment.exercise_sessions.show.abandoned") }
  if (!reasons.includes("exercise_archived")) return redirectTo(c, `/exercises/${exercisePublicId}`, abandoned)

  const detail = await new ExerciseDetailQuery().call({ publicId: exercisePublicId, reveal: false })
  if (!detail) return notFound(c)
  const anchor = detail.essential ? `notion-${detail.essential.slug}` : "toute-la-lecon"
  return redirectTo(c, `/courses/${detail.course.slug}#${anchor}`, { alert: t("assessment.exercise_copies.create.archived") })
}

function submitCopy(): SubmitExerciseCopy {
  const shared = {
    sessions: new ExerciseSessionRepository(),
    exercises: new ExerciseRepository(),
    policy: new SubmitAttemptPolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
  }
  const close = new CloseExerciseSession({
    ...shared,
    badges: new BadgeRepository(),
    gaps: new KnowledgeGapRepository(),
    pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
    eventLog: new EventLogRepository(),
    memberships: new MembershipRepository(),
  })
  return new SubmitExerciseCopy({ ...shared, close })
}

export default (router: Router): void => {
  router.post("/api/sessions/:public_id/copy", roles("student"), async (c) => {
    const { actor } = c.var
    const sessionPublicId = c.req.param("public_id")
    const { answers } = await readJson(c, copyBody)
    const play = await new SessionPlayQuery().copy({ publicId: sessionPublicId })
    if (!play) return notFound(c)
    // Sa propre copie hors niveau (ouverte avant la règle de l'UDR-0013) ne se rend plus : 404. Celle d'un autre élève est refusée par
    // le use case (403), sans rien dire de son niveau.
    const refusal = play.studentId === actor.userId ? await refuseOutOfLevel(c, { sessionPublicId }) : null
    if (refusal) return refusal

    const dto = new CopyInput({ sessionPublicId, answers: postedAnswers(answers, play) })
    const result = await submitCopy().call({ actor, dto })
    if (!result.ok && result.code === "invalid") return sendErrors(c, copyErrors(result))
    if (!result.ok && result.code === "conflict") return leaveCopy(c, result, play)
    return sendResult(c, result, (submitted) => redirectTo(c, `/sessions/${submitted.sessionPublicId}/result`))
  })
}
