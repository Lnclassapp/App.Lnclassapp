import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { StudentAccessPort } from "../../billing/ports/student-access-port.ts"
import type { PushPassPort } from "../../communication/ports/push-pass-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { OfflineCopyInput } from "../dtos/offline-copy-input.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseSession, NewExerciseSession } from "../entities/exercise-session.ts"
import type { BadgeLevel } from "../entities/grading.ts"
import { OfflineCopyWindow } from "../entities/offline-copy-window.ts"
import { RestartPause } from "../entities/restart-pause.ts"
import type { StartSessionPolicy } from "../policies/start-session-policy.ts"
import type { BadgeRepositoryPort } from "../ports/badge-repository-port.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { CopyAttempt, ExerciseSessionRepositoryPort } from "../ports/exercise-session-repository-port.ts"
import type { KnowledgeGapRepositoryPort } from "../ports/knowledge-gap-repository-port.ts"
import type { OfflinePackClaims, OfflinePackSignerPort } from "../ports/offline-pack-signer-port.ts"
import { gradeAnswer, unanswered } from "./grade-answer.ts"
import { activeAssignmentId, answeredCount, type ClassroomPorts, logCompletion, scorePercent, settle } from "./session-outcome.ts"
import { pausedFailure } from "./start-exercise-session.ts"
import { isReadableCopy } from "./submit-exercise-copy.ts"

/** session : enregistrée, ou déjà enregistrée sous cet identifiant ; alreadySynced : rien n'a été écrit cette fois. */
export type SyncedCopy = { readonly session: ExerciseSession; readonly alreadySynced: boolean }

type Dependencies = ClassroomPorts & {
  signer: OfflinePackSignerPort
  exercises: Pick<ExerciseRepositoryPort, "findByPublicId">
  sessions: ExerciseSessionRepositoryPort
  gaps: KnowledgeGapRepositoryPort
  badges: BadgeRepositoryPort
  policy: Pick<StartSessionPolicy, "call">
  transaction: TransactionPort
  clock: Clock
  access: StudentAccessPort
  /** L'empreinte courante de l'exercice, celle que le paquet a signée : un écart, l'exercice a changé (menace C3). */
  currentDigest: (exercise: Exercise) => Promise<string>
  /** Demandé quand une copie est rangée : sa correction part tout de suite (ADR-0147, amendement II). */
  pushPass: PushPassPort
  eventLog?: Pick<EventLogPort, "record"> | null
}

type Copy = { actor: Actor; exercise: Exercise; pack: OfflinePackClaims; dto: OfflineCopyInput; clientCopyId: string }

export class SyncOfflineCopy {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Les droits sont jugés à l'heure de réception, pas à l'heure d'origine.
   * → SyncedCopy | forbidden (pas un élève ; ["wrong_owner"] : jeton d'un autre élève, d'un autre exercice ou altéré ; ["expired"] ;
   *   ["not_published"] : exercice retiré) | conflict (["stale"] : exercice modifié ; ["paused"] et resume_at : 3 copies d'affilée)
   *   | locked (["subscription_required"]) | invalid (copie illisible, question étrangère) | not_found (exercice absent)
   */
  async call({ actor, dto }: { actor: Actor | null; dto: OfflineCopyInput }): Promise<Result<SyncedCopy>> {
    if (!actor?.isStudent) return failure("forbidden")
    const { clientCopyId, exercisePublicId, packToken } = dto
    if (!dto.isValid || clientCopyId === null || exercisePublicId === null || packToken === null)
      return failure("invalid", dto.errors.toRecord())

    const pack = await this.#deps.signer.verify({ token: packToken })
    if (!pack) {
      const expired = await this.#deps.signer.isExpired({ token: packToken })
      return failure("forbidden", { base: [expired ? "expired" : "wrong_owner"] })
    }
    if (pack.studentId !== actor.userId) return failure("forbidden", { base: ["wrong_owner"] })

    const existing = await this.#deps.sessions.findByClientCopyId({ studentId: actor.userId, clientCopyId })
    if (existing) return success({ session: existing, alreadySynced: true })

    const exercise = await this.#deps.exercises.findByPublicId({ publicId: exercisePublicId })
    if (!exercise) return failure("not_found")
    if (exercise.id !== pack.exerciseId) return failure("forbidden", { base: ["wrong_owner"] })

    const refused = await this.#refusal(actor, exercise, pack)
    if (refused) return refused

    const stored = await this.#deps.transaction.call(() => this.#store({ actor, exercise, pack, dto, clientCopyId }))
    if (stored.ok && !stored.value.alreadySynced) await this.#deps.pushPass.request()
    return stored
  }

  /** null si la copie peut être rangée, sinon le refus (rien n'est écrit). */
  async #refusal(actor: Actor, exercise: Exercise, pack: OfflinePackClaims): Promise<Failure | null> {
    const allowed = this.#deps.policy.call({ actor, exercise })
    if (!allowed.ok) return allowed
    if ((await this.#deps.currentDigest(exercise)) !== pack.digest) return failure("conflict", { base: ["stale"] })

    const access = await this.#deps.access.call({ studentId: actor.userId, at: this.#deps.clock.now() })
    return access.isBlocked ? failure("locked", { base: ["subscription_required"] }) : null
  }

  async #store(copy: Copy): Promise<Result<SyncedCopy>> {
    const { actor, exercise, dto, clientCopyId } = copy
    const { sessions, clock } = this.#deps
    const paused = await this.#pauseRefusal(actor, exercise, clock.now())
    if (paused) return paused

    const attempts = grade(exercise, dto, clientCopyId)
    if (!attempts.ok) return attempts

    const receivedAt = clock.now()
    const session = await this.#buildSession(copy, attempts.value, receivedAt)
    const recorded = await sessions.recordOfflineCopy({ session, attempts: attempts.value, clientCopyId, receivedAt })
    if (recorded === "duplicate") {
      // Une course : l'autre envoi de la même copie a écrit entre notre lecture et notre écriture.
      const existing = await sessions.findByClientCopyId({ studentId: actor.userId, clientCopyId })
      return existing ? success({ session: existing, alreadySynced: true }) : failure("conflict")
    }

    await this.#settle(actor, recorded, exercise, receivedAt)
    return success({ session: recorded, alreadySynced: false })
  }

  /** La pause des 3 copies, relue sous le verrou (élève, exercice) : deux envois en même temps ne passent pas tous deux la 3e copie. */
  async #pauseRefusal(actor: Actor, exercise: Exercise, now: Date): Promise<Failure | null> {
    const key = { studentId: actor.userId, exerciseId: exercise.id }
    await this.#deps.sessions.lockRestartWindow(key)
    const resumeAt = RestartPause.resumeAt({ completions: await this.#deps.sessions.recentCompletions(key), now })
    return resumeAt ? pausedFailure(resumeAt) : null
  }

  async #buildSession(copy: Copy, attempts: readonly CopyAttempt[], receivedAt: Date): Promise<NewExerciseSession> {
    const { exercise, dto, pack } = copy
    const { issuedAt } = pack
    const studentId = copy.actor.userId
    const completedAt = OfflineCopyWindow.clamp({ time: dto.submittedAt, issuedAt, receivedAt })
    const startedAt = OfflineCopyWindow.clamp({ time: dto.startedAt, issuedAt, receivedAt })
    const gap = await this.#deps.gaps.pendingFor({ studentId, essentialId: exercise.essentialId })
    return {
      studentId,
      exerciseId: exercise.id,
      status: "completed",
      questionCount: exercise.questions.length,
      answeredCount: attempts.length,
      correctCount: attempts.filter((attempt) => attempt.correct).length,
      progressPercent: 100,
      // La règle de la clôture en ligne.
      scorePercent: scorePercent(exercise.questions, attempts),
      kind: gap ? "remediation" : "standard",
      knowledgeGapId: gap?.id ?? null,
      // Comme au démarrage en ligne, y compris un devoir encore à rendre (décision du porteur, 2026-11-12) : la marque « corrigé
      // reçu » se lit alors côté enseignant.
      classroomAssignmentId: await activeAssignmentId(this.#deps, studentId, exercise),
      startedAt: new Date(Math.min(startedAt.getTime(), completedAt.getTime())),
      completedAt,
    }
  }

  /** Les suites de la clôture en ligne : médaille, lacune ouverte, comptée ou levée, puis les événements. */
  async #settle(actor: Actor, session: ExerciseSession, exercise: Exercise, now: Date): Promise<void> {
    const { questions, essentialId } = exercise
    const score = session.scorePercent ?? 0
    const answered = answeredCount(questions, await this.#deps.sessions.attempts({ sessionId: session.id }))
    const { medal } = await settle(this.#deps, { session, score, answered, questionCount: questions.length, essentialId, now })
    await this.#logEvents(actor, session, medal, score)
  }

  /**
   * Les mêmes événements que la clôture en ligne, au moment où l'élève a rendu la copie (jour d'Abidjan du travail, pas de la
   * réception), puis offline_copy_synced, une fois par copie rangée, à l'heure où le serveur la reçoit.
   */
  async #logEvents(actor: Actor, session: ExerciseSession, medal: BadgeLevel | null, score: number): Promise<void> {
    const { eventLog, memberships, clock } = this.#deps
    if (!eventLog) return

    const { schoolId, userId } = actor
    const classroomId = (await memberships.primaryFor({ studentId: userId }))?.classroomId ?? null
    const completedAt = session.completedAt ?? clock.now()
    await logCompletion(eventLog, { session, schoolId, classroomId, medal, score, completedAt })
    await eventLog.record({
      event: new Event({
        name: "offline_copy_synced",
        userId,
        role: "student",
        schoolId,
        classroomId,
        occurredAt: clock.now(),
        dedupKey: `offsync:${session.publicId}`,
        properties: { exercise_id: session.exerciseId },
      }),
    })
  }
}

/**
 * Une tentative par question de l'exercice, dans l'ordre. Les indices d'affichage se rapportent au mélange dont la graine est
 * l'identifiant de l'exercice (le paquet porte cet ordre en clair). Une réponse mal formée n'est pas rangée par l'appareil : elle
 * compte non répondue ici ; une copie illisible ou une question étrangère refuse la copie entière (menace R5).
 */
function grade({ id, questions }: Exercise, dto: OfflineCopyInput, clientCopyId: string): Result<CopyAttempt[]> {
  const form = dto.toCopyInput({ sessionPublicId: clientCopyId })
  if (!isReadableCopy(form, questions)) return failure("invalid", { base: ["invalid_copy"] })

  return success(
    questions.map((question) => {
      const input = form.answers.get(question.id)
      const graded = input && question.kind?.INPUT !== "none" ? gradeAnswer(id, question, input) : null
      return graded && "attempt" in graded ? graded.attempt : unanswered(question)
    }),
  )
}
