import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { isBlank } from "../entities/text.ts"
import type { SubmitAttemptPolicy } from "../policies/submit-attempt-policy.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { ExerciseSessionRepositoryPort } from "../ports/exercise-session-repository-port.ts"

/** hint : le texte de l'indice, rendu seulement ici, jamais dans la page de la copie. */
export type OpenedHint = { readonly questionId: number; readonly hint: string }

type Input = { actor: Actor | null; publicId: string; questionId: number }

export class OpenHint {
  readonly #sessions: ExerciseSessionRepositoryPort
  readonly #exercises: Pick<ExerciseRepositoryPort, "find">
  readonly #policy: Pick<SubmitAttemptPolicy, "call">
  readonly #transaction: TransactionPort

  constructor(deps: {
    sessions: ExerciseSessionRepositoryPort
    exercises: Pick<ExerciseRepositoryPort, "find">
    policy: Pick<SubmitAttemptPolicy, "call">
    transaction: TransactionPort
  }) {
    this.#sessions = deps.sessions
    this.#exercises = deps.exercises
    this.#policy = deps.policy
    this.#transaction = deps.transaction
  }

  /**
   * not_found : copie introuvable, d'un autre élève, rendue ou abandonnée, question hors de l'exercice ou sans indice. Un seul
   * code pour tous ces refus : rien ne dit à un tiers que la copie existe.
   */
  call(input: Input): Promise<Result<OpenedHint>> {
    return this.#transaction.call(() => this.#locked(input))
  }

  async #locked({ actor, publicId, questionId }: Input): Promise<Result<OpenedHint>> {
    const session = await this.#sessions.findByPublicId({ publicId, lock: true })
    if (!session || !this.#policy.call({ actor, session }).ok) return failure("not_found")

    const exercise = await this.#exercises.find({ id: session.exerciseId })
    const question = exercise?.questions.find(({ id }) => id === questionId)
    if (!question?.hint || isBlank(question.hint)) return failure("not_found")

    await this.#sessions.recordHint({ sessionId: session.id, questionId })
    return success({ questionId, hint: question.hint })
  }
}
