import { databaseTransaction } from "@lnclass/db"
import { CopyInput } from "@lnclass/domain/assessment/dtos/copy-input"
import { Question } from "@lnclass/domain/assessment/entities/question"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import { SubmitAttemptPolicy } from "@lnclass/domain/assessment/policies/submit-attempt-policy"
import { CheckExerciseOnSheet } from "@lnclass/domain/assessment/use-cases/check-exercise-on-sheet"
import { CloseExerciseSession } from "@lnclass/domain/assessment/use-cases/close-exercise-session"
import { StartExerciseSession } from "@lnclass/domain/assessment/use-cases/start-exercise-session"
import { SubmitExerciseCopy } from "@lnclass/domain/assessment/use-cases/submit-exercise-copy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { type SheetCheckCode, type SheetCheckRefusal, sheetCheckBody } from "#contracts/assessment/sheet-checks.ts"
import { t } from "#i18n/server.ts"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { forbidden, redirectTo, sendErrors } from "#server/http/responses.ts"
import { isSubscriptionRequired, redirectSubscriptionRequired } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ExerciseDetailQuery, type ExerciseDetailQuestion } from "#server/infrastructure/assessment/queries/exercise-detail-query.ts"
import { BadgeRepository } from "#server/infrastructure/assessment/repositories/badge-repository.ts"
import { isOutage } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { PendingAssignmentRepository } from "#server/infrastructure/assessment/repositories/pending-assignment-repository.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { enqueue } from "#server/jobs/runner.ts"

/** L'ancre d'une feuille : notion-<slug>, toute-la-lecon, sujet-<n>, devoir-<envoi>. */
const SHEET_ANCHOR = /^[a-z0-9_-]{1,255}$/
/** Une clé que CopyInput refuse : la copie entière ne se lit pas. */
const UNREADABLE = "inconnue"

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

export default (router: Router): void => {
  // « Vérifier ma réponse » et « Rendre à l'enseignant » : une copie rendue, puis sa page de résultat ; un refus se dit dans l'exercice.
  router.post("/api/exercises/:exercise_public_id/sheet_check", roles("student"), async (c) => {
    const { actor } = c.var
    const exercisePublicId = c.req.param("exercise_public_id")
    const refusal = await refuseOutOfLevel(c, { exercisePublicId })
    if (refusal) return refusal

    const { copy, return_to: returnTo, sheet, assignment_public_id: posted } = await readJson(c, sheetCheckBody)
    // Seul un texte est lu ; le use case vérifie que ce devoir est à l'élève.
    const assignmentPublicId = typeof posted === "string" && posted.trim() !== "" ? posted : null
    try {
      const detail = await new ExerciseDetailQuery().call({ publicId: exercisePublicId, reveal: false })
      const questions = detail?.questions ?? []
      const answers = postedAnswers(isRecord(copy) ? copy.answers : null, questions)
      const result = await checkExercise().call({ actor, exercisePublicId, answers, assignmentPublicId })
      if (result.ok) {
        // Deux retours seulement, jamais une adresse.
        const query = new URLSearchParams({ return_to: assignmentPublicId || returnTo === "class" ? "class" : "sheet" })
        if (typeof sheet === "string" && SHEET_ANCHOR.test(sheet)) query.set("sheet", sheet)
        return redirectTo(c, `/sessions/${result.value.sessionPublicId}/result?${query}`)
      }
      if (result.code === "forbidden") return forbidden(c)
      if (isSubscriptionRequired(result)) return redirectSubscriptionRequired(c, { returnTo: `/exercises/${exercisePublicId}` })
      const { resume_at: resumeAt } = result.errors
      return refused(c, {
        code: codeOf(result),
        resumeAt: typeof resumeAt?.[0] === "string" ? resumeAt[0] : null,
        lines: questionLines(result, questions),
      })
    } catch (error) {
      if (!(error instanceof pg.DatabaseError || isOutage(error))) throw error
      // Une panne n'est jamais avalée : elle est signalée, et l'élève relit « Réessaie » avec ses réponses.
      const context = { user_id: actor.userId, exercise_public_id: exercisePublicId, assignment_public_id: assignmentPublicId }
      errorReporter.report(error, { handled: true, severity: "error", source: "sheet_check", context })
      return refused(c, { code: "failed", resumeAt: null, lines: [] })
    }
  })
}

/** 422 sans erreur de champ : le message se montre dans l'exercice, réponses gardées. */
const refused = (c: AppContext, refusal: SheetCheckRefusal): Response => sendErrors(c, {}, 422, refusal)

/**
 * Ce que l'élève a posté, champ par champ, sans autre clé que celles que la saisie lit. La feuille poste le numéro de la question ;
 * son identifiant se retrouve ici et ne sort jamais.
 */
function postedAnswers(posted: unknown, questions: readonly ExerciseDetailQuestion[]): Record<string, unknown> {
  if (!isRecord(posted)) return {}
  const ids = new Map(questions.map(({ id }, index) => [String(index + 1), String(id)]))
  return Object.fromEntries(
    Object.entries(posted).map(([number, fields]) => [
      ids.get(number) ?? `${UNREADABLE}-${number}`,
      isRecord(fields) ? Object.fromEntries(CopyInput.FIELDS.filter((name) => name in fields).map((name) => [name, fields[name]])) : {},
    ]),
  )
}

function codeOf({ code, errors }: Failure): SheetCheckCode {
  const base = errors.base ?? []
  if (base.includes("paused")) return "paused"
  if (base.includes("assigned_pending")) return "assigned_pending"
  if (base.includes("assignment_closed")) return "assignment_closed"
  if (code === "invalid") return "invalid_copy"
  return code === "not_found" || base.includes("exercise_archived") ? "archived" : "failed"
}

/** Une ligne par question refusée, « Question e : coche 2 réponses. » ; aucune pour une copie qui ne se lit pas. */
function questionLines({ code, errors }: Failure, questions: readonly ExerciseDetailQuestion[]): string[] {
  if (code !== "invalid") return []
  const problems = new Map<number, unknown[]>()
  for (const [key, entries] of Object.entries(errors)) {
    const rank = /^(\d+)\./.exec(key)?.[1]
    if (rank !== undefined) problems.set(Number(rank), [...(problems.get(Number(rank)) ?? []), ...entries])
  }
  return [...problems].map(([rank, codes]) => {
    const hint = codes.find((entry) => entry === "wrong_selection" || entry === "not_a_number") ?? "other"
    const count = expectedOf(questions[rank - 1])
    return t("assessment.sheet_checks.errors.invalid_question", {
      letter: String.fromCharCode(96 + rank),
      hint: t(`assessment.sheet_checks.errors.invalid_hints.${hint}`, { count }),
    })
  })
}
const EXPECTED: Readonly<Record<string, number | undefined>> = Question.EXPECTED
const expectedOf = (question: ExerciseDetailQuestion | undefined): number => (question && EXPECTED[question.questionType]) ?? 1

function checkExercise(): CheckExerciseOnSheet {
  const memberships = new MembershipRepository()
  const assignments = new AssignmentRepository()
  const shared = {
    sessions: new ExerciseSessionRepository(),
    exercises: new ExerciseRepository(),
    transaction: databaseTransaction,
    clock: systemClock,
  }
  const gaps = new KnowledgeGapRepository()
  const eventLog = new EventLogRepository()
  const starting = new StartSessionPolicy()
  const answering = new SubmitAttemptPolicy()
  return new CheckExerciseOnSheet({
    start: new StartExerciseSession({
      ...shared,
      gaps,
      memberships,
      assignments,
      policy: starting,
      access: new StudentAccessQuery(),
      eventLog,
    }),
    submit: new SubmitExerciseCopy({
      ...shared,
      policy: answering,
      close: new CloseExerciseSession({
        ...shared,
        policy: answering,
        badges: new BadgeRepository(),
        gaps,
        pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
        eventLog,
        memberships,
      }),
    }),
    exercises: shared.exercises,
    policy: starting,
    pending: new PendingAssignmentRepository(),
    transaction: databaseTransaction,
    assignments,
    memberships,
  })
}
