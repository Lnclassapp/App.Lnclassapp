import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import type { ErrorEntry } from "../../shared/errors.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { CopyInput } from "../dtos/copy-input.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"
import type { SubmitAttemptPolicy } from "../policies/submit-attempt-policy.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { CopyAttempt, ExerciseSessionRepositoryPort } from "../ports/exercise-session-repository-port.ts"
import type { ClosedSession, CloseExerciseSession } from "./close-exercise-session.ts"
import { gradeAnswer, unanswered } from "./grade-answer.ts"
import { Rollback, rolledBack } from "./rollback.ts"

/** alreadyClosed : la copie était déjà rendue, rien n'a été écrit ; closed : null dans ce cas. */
export type SubmittedCopy = {
  readonly sessionPublicId: string
  readonly alreadyClosed: boolean
  readonly closed: ClosedSession | null
}

type Dependencies = {
  sessions: ExerciseSessionRepositoryPort
  exercises: Pick<ExerciseRepositoryPort, "find">
  policy: Pick<SubmitAttemptPolicy, "call">
  close: Pick<CloseExerciseSession, "call">
  transaction: TransactionPort
  clock: Clock
}

export class SubmitExerciseCopy {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → SubmittedCopy | not_found | forbidden (autre élève, autre rôle)
   *   | invalid : par question refusée, « <numéro>.<champ> » : codes ; { base: ["invalid_copy"] } pour une copie qui ne se lit pas
   *     (question étrangère, trop de réponses) ; rien n'est écrit
   *   | conflict { base: ["session_closed"] } (abandonnée), ["exercise_archived"], ["already_answered"]
   */
  call(input: { actor: Actor | null; dto: CopyInput }): Promise<Result<SubmittedCopy>> {
    return rolledBack(() => this.#deps.transaction.call(() => this.#locked(input)))
  }

  async #locked({ actor, dto }: { actor: Actor | null; dto: CopyInput }): Promise<Result<SubmittedCopy>> {
    // Verrou : deux envois de la même copie passent l'un après l'autre, le second ne trouve plus rien à écrire.
    const session = await this.#deps.sessions.findByPublicId({ publicId: dto.sessionPublicId ?? "", lock: true })
    if (!session) return failure("not_found")
    if (!actor?.isStudent || session.studentId !== actor.userId) return failure("forbidden")
    if (session.isCompleted) return success({ sessionPublicId: session.publicId, alreadyClosed: true, closed: null })

    const allowed = this.#deps.policy.call({ actor, session })
    if (!allowed.ok) return allowed.errors.base?.includes("session_closed") ? { ...allowed, code: "conflict" } : allowed

    return this.#submit(actor, session, dto)
  }

  async #submit(actor: Actor, session: ExerciseSession, dto: CopyInput): Promise<Result<SubmittedCopy>> {
    const { exercises, sessions, close, clock } = this.#deps
    const exercise = await exercises.find({ id: session.exerciseId })
    if (!exercise) return failure("not_found")
    if (exercise.status === "archived") return failure("conflict", { base: ["exercise_archived"] })

    const attempts = grade(session, exercise, dto)
    if (!attempts.ok) return attempts

    const recorded = await sessions.recordCopy({ sessionId: session.id, attempts: attempts.value, at: clock.now() })
    if (recorded === "duplicate") return failure("conflict", { base: ["already_answered"] })

    // Une clôture refusée annule tout : les tentatives écrites ne restent pas sans session close.
    const closed = await close.call({ actor, session, essentialId: exercise.essentialId })
    if (!closed.ok) throw new Rollback(closed)

    return success({ sessionPublicId: session.publicId, alreadyClosed: false, closed: closed.value })
  }
}

/** Une tentative par question de l'exercice, dans l'ordre. Une réponse mal formée refuse la copie entière. */
function grade(session: ExerciseSession, { questions }: Exercise, dto: CopyInput): Result<CopyAttempt[]> {
  if (!isReadableCopy(dto, questions)) return failure("invalid", { base: ["invalid_copy"] })

  const errors: Record<string, readonly ErrorEntry[]> = {}
  const attempts = questions.map((question, index) => {
    const input = dto.answers.get(question.id)
    // Le cahier n'a aucun champ : rien de ce qui est posté n'est lu, ni compté, ni noté.
    if (!input || question.kind?.INPUT === "none") return unanswered(question)

    const graded = gradeAnswer(session.id, question, input)
    if ("attempt" in graded) return graded.attempt
    for (const [field, codes] of Object.entries(graded.problems)) errors[`${index + 1}.${field}`] = codes
    return unanswered(question)
  })
  return Object.keys(errors).length === 0 ? success(attempts) : failure("invalid", errors)
}

/** Lue en entier, sans question étrangère ni plus de réponses que de questions. */
export const isReadableCopy = (dto: CopyInput, questions: Exercise["questions"]): boolean =>
  dto.isValid &&
  dto.answers.size <= questions.length &&
  [...dto.answers.keys()].every((id) => questions.some((question) => question.id === id))
