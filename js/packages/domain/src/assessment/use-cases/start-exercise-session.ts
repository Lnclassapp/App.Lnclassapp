import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { StudentAccessPort } from "../../billing/ports/student-access-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseSession, NewExerciseSession } from "../entities/exercise-session.ts"
import { RestartPause } from "../entities/restart-pause.ts"
import type { StartSessionPolicy } from "../policies/start-session-policy.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { ExerciseSessionRepositoryPort } from "../ports/exercise-session-repository-port.ts"
import type { KnowledgeGapRepositoryPort } from "../ports/knowledge-gap-repository-port.ts"
import { activeAssignmentId, type ClassroomPorts } from "./session-outcome.ts"

type Dependencies = ClassroomPorts & {
  exercises: Pick<ExerciseRepositoryPort, "findByPublicId">
  sessions: ExerciseSessionRepositoryPort
  gaps: KnowledgeGapRepositoryPort
  policy: Pick<StartSessionPolicy, "call">
  transaction: TransactionPort
  clock: Clock
  access: StudentAccessPort
  eventLog?: Pick<EventLogPort, "record"> | null
}

export type StartExerciseSessionInput = {
  actor: Actor | null
  exercisePublicId: string
  restart?: boolean
  /** false : rattachée à aucune assignation (copie d'entraînement refaite après le rendu d'un devoir). */
  attachAssignment?: boolean
}

export class StartExerciseSession {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → ExerciseSession | not_found (exercice absent, ou non publié : le brouillon n'existe pas pour l'élève) | forbidden
   *   | conflict (en pause après 3 copies d'affilée, ADR-0115 : base ["paused"] et resume_at, voir pausedFailure)
   *   | locked (période gratuite finie, sans abonnement : base ["subscription_required"], rien n'est écrit)
   */
  async call({
    actor,
    exercisePublicId,
    restart = false,
    attachAssignment = true,
  }: StartExerciseSessionInput): Promise<Result<ExerciseSession>> {
    const exercise = await this.#deps.exercises.findByPublicId({ publicId: exercisePublicId })
    if (!exercise) return failure("not_found")

    const allowed = this.#deps.policy.call({ actor, exercise })
    if (!allowed.ok) return allowed.errors.base?.includes("not_published") ? failure("not_found") : allowed
    if (!actor) return failure("forbidden")

    const access = await this.#deps.access.call({ studentId: actor.userId, at: this.#deps.clock.now() })
    if (access.isBlocked) return failure("locked", { base: ["subscription_required"] })

    return this.#deps.transaction.call(() => this.#openSession(actor, exercise, restart, attachAssignment))
  }

  /**
   * L'index partiel tranche un double clic : start renvoie alors la session déjà ouverte. Reprendre la copie ouverte n'est pas
   * une nouvelle copie : la pause ne la touche pas.
   */
  async #openSession(actor: Actor, exercise: Exercise, restart: boolean, attachAssignment: boolean): Promise<Result<ExerciseSession>> {
    const { sessions, clock, eventLog } = this.#deps
    const key = { studentId: actor.userId, exerciseId: exercise.id }
    const current = await sessions.startedFor(key)
    if (current && !restart) return success(current)

    const resumeAt = RestartPause.resumeAt({ completions: await sessions.recentCompletions(key), now: clock.now() })
    if (resumeAt) return pausedFailure(resumeAt)

    if (current) {
      await sessions.abandon({ id: current.id, at: clock.now() })
      if (eventLog) await this.#logAbandon(eventLog, actor, current)
    }
    const started = await sessions.start({ session: await this.#newSession(actor, exercise, attachAssignment) })
    if (eventLog) await this.#logStart(eventLog, actor, started)
    return success(started)
  }

  /** exercise_started (clé start:<séance>) : une séance ouverte, jamais une reprise. Le journal ne fait jamais échouer le démarrage. */
  async #logStart(log: Pick<EventLogPort, "record">, actor: Actor, session: ExerciseSession): Promise<void> {
    await log.record({
      event: new Event({
        ...(await this.#who(actor)),
        name: "exercise_started",
        dedupKey: `start:${session.publicId}`,
        properties: {
          exercise_id: session.exerciseId,
          assigned: session.classroomAssignmentId !== null,
          kind: session.kind,
        },
      }),
    })
  }

  /** exercise_abandoned (clé abandon:<séance>) : « Recommencer » ferme la séance ouverte ; réponses données et devoir, jamais le contenu. */
  async #logAbandon(log: Pick<EventLogPort, "record">, actor: Actor, session: ExerciseSession): Promise<void> {
    await log.record({
      event: new Event({
        ...(await this.#who(actor)),
        name: "exercise_abandoned",
        dedupKey: `abandon:${session.publicId}`,
        properties: {
          exercise_id: session.exerciseId,
          answered: session.answeredCount,
          assigned: session.classroomAssignmentId !== null,
        },
      }),
    })
  }

  async #who({ userId, schoolId }: Actor) {
    const membership = await this.#deps.memberships.primaryFor({ studentId: userId })
    const classroomId = membership?.classroomId ?? null
    return { userId, role: "student", schoolId, classroomId, occurredAt: this.#deps.clock.now() } as const
  }

  /** Le nombre de questions est figé au démarrage (ADR-0054) ; une lacune en attente fait une remédiation (ADR-0043). */
  async #newSession({ userId: studentId }: Actor, exercise: Exercise, attachAssignment: boolean): Promise<NewExerciseSession> {
    const gap = await this.#deps.gaps.pendingFor({ studentId, essentialId: exercise.essentialId })
    return {
      studentId,
      exerciseId: exercise.id,
      status: "started",
      questionCount: exercise.questions.length,
      answeredCount: 0,
      correctCount: 0,
      progressPercent: 0,
      scorePercent: null,
      kind: gap ? "remediation" : "standard",
      knowledgeGapId: gap?.id ?? null,
      classroomAssignmentId: attachAssignment ? await activeAssignmentId(this.#deps, studentId, exercise) : null,
      startedAt: this.#deps.clock.now(),
      completedAt: null,
    }
  }
}

/** resume_at : l'heure de reprise, en ISO 8601 (une erreur ne porte que des textes) ; l'appelant la relit avec new Date. */
export const pausedFailure = (resumeAt: Date): Failure => failure("conflict", { base: ["paused"], resume_at: [resumeAt.toISOString()] })
