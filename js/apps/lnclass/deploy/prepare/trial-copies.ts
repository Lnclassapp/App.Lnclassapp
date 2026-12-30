// La copie d'un élève fictif : on vise une note, les réponses suivent, et ce sont les vrais use cases qui corrigent et donnent la médaille.
import { databaseTransaction, db, sql } from "@lnclass/db"
import { CopyInput } from "@lnclass/domain/assessment/dtos/copy-input"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import type { Question } from "@lnclass/domain/assessment/entities/question"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import { SubmitAttemptPolicy } from "@lnclass/domain/assessment/policies/submit-attempt-policy"
import { CloseExerciseSession } from "@lnclass/domain/assessment/use-cases/close-exercise-session"
import { StartExerciseSession } from "@lnclass/domain/assessment/use-cases/start-exercise-session"
import { SubmitExerciseCopy } from "@lnclass/domain/assessment/use-cases/submit-exercise-copy"
import { Access } from "@lnclass/domain/billing/entities/access"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { fixedClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { BadgeRepository } from "#server/infrastructure/assessment/repositories/badge-repository.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"

/** Ce que l'élève a réussi. missed : il s'arrête avant la moitié, sans médaille. */
export type Outcome = "missed" | "bronze" | "silver" | "gold" | "perfect"

/**
 * La part des points visée, en pour cent : le milieu de chaque palier. L'argent (14 à 15 sur 20) demande au moins sept questions : sur six,
 * quatre justes font 13 et cinq font 16.
 */
const TARGETS: Record<Outcome, number> = { missed: 25, bronze: 57, silver: 74, gold: 86, perfect: 100 }

export const expectOk = <T>(result: Result<T>, step: string): T => {
  if (result.ok) return result.value
  throw new Error(`${step} : ${result.code} ${JSON.stringify(result.errors)}`)
}

/** Aucun envoi : ces copies datent d'hier, un téléphone ne doit rien en recevoir aujourd'hui. */
export const noPush = { request: async (): Promise<void> => {} }
/** Un élève fictif n'ouvre jamais l'application : la période gratuite ne le concerne pas. */
const access = { call: async (): Promise<Access> => new Access({ status: "beta", daysLeft: null, subscribedUntil: null }) }

/** Une copie commencée à startedAt et rendue minutes plus tard. */
export async function handIn(copy: {
  actor: Actor
  exercisePublicId: string
  outcome: Outcome
  startedAt: Date
  minutes: number
}): Promise<void> {
  const { actor, exercisePublicId, outcome, startedAt, minutes } = copy
  const shared = {
    exercises: new ExerciseRepository(),
    sessions: new ExerciseSessionRepository(),
    gaps: new KnowledgeGapRepository(),
    memberships: new MembershipRepository(),
    eventLog: new EventLogRepository(),
    transaction: databaseTransaction,
  }
  const start = new StartExerciseSession({
    ...shared,
    assignments: new AssignmentRepository(),
    policy: new StartSessionPolicy(),
    clock: fixedClock(startedAt),
    access,
  })
  const session = expectOk(await start.call({ actor, exercisePublicId }), "exercice non commencé")
  const exercise = await shared.exercises.find({ id: session.exerciseId })
  if (exercise === null) throw new Error("exercice introuvable")

  const handedIn = { ...shared, policy: new SubmitAttemptPolicy(), clock: fixedClock(new Date(startedAt.getTime() + minutes * 60_000)) }
  const close = new CloseExerciseSession({ ...handedIn, badges: new BadgeRepository(), pushPass: noPush })
  const answers = answersFor(exercise.questions, outcome, session.id)
  const dto = new CopyInput({ sessionPublicId: session.publicId, answers })
  expectOk(await new SubmitExerciseCopy({ ...handedIn, close }).call({ actor, dto }), "copie refusée")
  await date(session.id)
}

/** Les repositories datent la ligne du moment où ils l'écrivent ; la copie, elle, a été faite un autre jour. */
async function date(sessionId: number): Promise<void> {
  await sql`UPDATE exercise_sessions SET created_at = started_at, updated_at = completed_at WHERE id = ${sessionId}`.execute(db())
  await sql`UPDATE exercise_badges SET created_at = awarded_at, updated_at = awarded_at WHERE exercise_session_id = ${sessionId}`.execute(
    db(),
  )
}

function answersFor(questions: readonly Question[], outcome: Outcome, sessionId: number): Record<string, unknown> {
  const graded = questions.filter((question) => question.isAutoGraded)
  const right = closestTo(TARGETS[outcome], graded, sessionId)
  // Le corrigé d'une question rédigée n'est pas noté : l'élève écrit une phrase, ou laisse vide s'il s'est arrêté.
  const answered = outcome === "missed" ? right : new Set(questions)
  return Object.fromEntries(
    questions
      .filter((question) => answered.has(question))
      .map((question) => [String(question.id), answer(question, right.has(question), sessionId)]),
  )
}

/** Les questions à réussir pour approcher la note visée. seed change le choix d'un élève à l'autre : ils ne ratent pas tous la même. */
function closestTo(target: number, questions: readonly Question[], seed: number): Set<Question> {
  const total = questions.reduce((sum, { points }) => sum + points, 0)
  const turned = questions.map((_, index) => questions[(index + seed) % questions.length] as Question)
  let best = new Set<Question>()
  let distance = Number.POSITIVE_INFINITY
  for (let choice = 0; choice < 2 ** turned.length; choice += 1) {
    const right = turned.filter((_, index) => choice & (1 << index))
    const gap = Math.abs((100 * right.reduce((sum, { points }) => sum + points, 0)) / total - target)
    if (gap < distance) [best, distance] = [new Set(right), gap]
  }
  return best
}

function answer(question: Question, right: boolean, sessionId: number): Record<string, unknown> {
  const shuffled = (avoid: number[] | null): number[] =>
    AnswerShuffle.for({ sessionId, questionId: question.id, ids: question.answerIds, avoid })
  switch (question.kindName) {
    case "choice": {
      const shown = shuffled(null)
      const good = question.correctAnswerIds
      // Faux : autant de cases cochées, mais une mauvaise réponse à la place d'une bonne.
      const wrong = [...shown.filter((id) => !good.includes(id)), ...good].slice(0, question.expectedCount)
      return { display_order: (right ? good : wrong).map((id) => String(shown.indexOf(id))) }
    }
    case "ordering":
    case "matching": {
      const shown = shuffled(question.idsByPosition)
      const solved = question.idsByPosition.map((id) => String(shown.indexOf(id)))
      return { display_order: right ? solved : [...solved.slice(1), ...solved.slice(0, 1)] }
    }
    default:
      return text(question, right, shuffled(null))
  }
}

/** Trous, nombre, liste ou texte libre : une réponse par case, sous blanks dès qu'il y en a plusieurs. */
function text(question: Question, right: boolean, shown: readonly number[]): Record<string, unknown> {
  if (question.kindName === "notebook") return {}
  if (!question.isAutoGraded) return { response_text: "J'ai suivi la méthode de la leçon, puis j'ai vérifié mon résultat." }
  const filled = Array.from({ length: question.blanks }, (_, blank) => {
    const options = question.answers.filter((option) => option.blank === blank)
    if (question.kindName === "select") return String(shown.indexOf(options.find(({ correct }) => correct === right)?.id ?? -1))
    const expected = options.find(({ correct }) => correct)?.content ?? ""
    if (right) return expected
    return question.kindName === "numeric" ? String(plainNumber(expected) + 10).replace(".", ",") : "je ne sais plus"
  })
  if (question.blanks > 1) return { blanks: Object.fromEntries(filled.map((value, blank) => [String(blank), value])) }
  return question.kindName === "select" ? { display_order: filled } : { response_text: filled[0] }
}

/** « 1 250,5 » et « −3 » s'écrivent à la française dans les leçons. */
const plainNumber = (written: string): number => Number(written.replace(/\s/g, "").replace("\u2212", "-").replace(",", "."))
