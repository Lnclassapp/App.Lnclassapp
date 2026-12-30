import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { PushPassPort } from "../../communication/ports/push-pass-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"
import type { BadgeLevel } from "../entities/grading.ts"
import type { SubmitAttemptPolicy } from "../policies/submit-attempt-policy.ts"
import type { BadgeRepositoryPort } from "../ports/badge-repository-port.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { ExerciseSessionRepositoryPort } from "../ports/exercise-session-repository-port.ts"
import type { KnowledgeGapRepositoryPort } from "../ports/knowledge-gap-repository-port.ts"
import { answeredCount, logCompletion, scorePercent, settle } from "./session-outcome.ts"

/** badgeLevel : la médaille de cette session (null pour une copie vide ou presque vide) ; earnedNow : le badge de l'élève vient de monter. */
export type ClosedSession = { readonly scorePercent: number; readonly badgeLevel: BadgeLevel | null; readonly earnedNow: boolean }

type Input = { actor: Actor | null; session: ExerciseSession; essentialId: number | null }

type Dependencies = {
  sessions: ExerciseSessionRepositoryPort
  exercises: Pick<ExerciseRepositoryPort, "find">
  badges: BadgeRepositoryPort
  gaps: KnowledgeGapRepositoryPort
  policy: Pick<SubmitAttemptPolicy, "call">
  transaction: TransactionPort
  clock: Clock
  /** Demandé quand la médaille de l'élève monte : elle part tout de suite (ADR-0147, amendement II). */
  pushPass: PushPassPort
  eventLog?: Pick<EventLogPort, "record"> | null
  /** Donne la classe de l'événement. */
  memberships?: Pick<MembershipRepositoryPort, "primaryFor"> | null
}

export class CloseExerciseSession {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Appelé par SubmitExerciseCopy, dans sa transaction. session : ouverte ; essentialId : notion de son exercice, null pour toute
   * la leçon. → ClosedSession | forbidden
   */
  async call(input: Input): Promise<Result<ClosedSession>> {
    const allowed = this.#deps.policy.call(input)
    if (!allowed.ok) return allowed

    const closed = await this.#deps.transaction.call(() => this.#close(input))
    if (closed.earnedNow) await this.#deps.pushPass.request()
    return success(closed)
  }

  async #close({ actor, session, essentialId }: Input): Promise<ClosedSession> {
    const { sessions, exercises, eventLog, memberships } = this.#deps
    const now = this.#deps.clock.now()
    const exercise = await exercises.find({ id: session.exerciseId })
    if (!exercise) throw new Error(`exercice introuvable : ${session.exerciseId}`)

    const { questions } = exercise
    const attempts = await sessions.attempts({ sessionId: session.id })
    const score = scorePercent(questions, attempts)
    await sessions.complete({ id: session.id, scorePercent: score, at: now })
    const answered = answeredCount(questions, attempts)
    const { medal, earnedNow } = await settle(this.#deps, {
      session,
      score,
      answered,
      questionCount: questions.length,
      essentialId,
      now,
    })
    if (eventLog) {
      const membership = await memberships?.primaryFor({ studentId: session.studentId })
      await logCompletion(eventLog, {
        session,
        schoolId: actor?.schoolId ?? null,
        classroomId: membership?.classroomId ?? null,
        medal,
        score,
        completedAt: now,
      })
    }
    return { scorePercent: score, badgeLevel: medal, earnedNow }
  }
}
