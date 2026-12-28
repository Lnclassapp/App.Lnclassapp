import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import { LevelAudience } from "../../catalog/entities/level-audience.ts"
import type { PushPassPort } from "../../communication/ports/push-pass-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { strip } from "../../identity/validation.ts"
import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { SessionDaysInput, type WeekdaysEntry } from "../dtos/session-days-input.ts"
import type { Assignable } from "../entities/assignable.ts"
import type { Assignment } from "../entities/assignment.ts"
import type { Classroom } from "../entities/classroom.ts"
import { SessionDays } from "../entities/session-days.ts"
import type { AssignPolicy } from "../policies/assign-policy.ts"
import type { SetSessionDaysPolicy } from "../policies/set-session-days-policy.ts"
import type { AssignmentRepositoryPort, ResolvedAssignable } from "../ports/assignment-repository-port.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { SessionDaysRepositoryPort } from "../ports/session-days-repository-port.ts"
import { author, Refused, refusable } from "./support.ts"

/** created : dans l'ordre choisi ; skipped : déjà assignées (actives) à la classe. */
export type SentExerciseBatch = {
  readonly classroom: Classroom
  readonly created: readonly Assignment[]
  readonly skipped: readonly Assignable[]
}

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  assignments: AssignmentRepositoryPort
  sessionDays: SessionDaysRepositoryPort
  transaction: TransactionPort
  policy: AssignPolicy
  sessionDaysPolicy: SetSessionDaysPolicy
  clock: Clock
  /** Demandé dès qu'au moins un exercice part : « Exercice assigné » part tout de suite (ADR-0147). */
  pushPass: PushPassPort
  eventLog: EventLogPort
}

type Input = {
  actor: Actor | null
  classroomPublicId: string
  /** Ce que le navigateur a envoyé, jamais cru : inconnus, doublons, liste trop longue, valeurs qui ne sont pas du texte. */
  exercisePublicIds: unknown
  weekdays?: WeekdaysEntry
  expectedDueOn?: string | null
}

type Sending = {
  actor: Actor
  classroom: Classroom
  assignables: readonly Assignable[]
  weekdays: readonly number[] | null
  expectedDueOn: string | null
}

/** De 1 à 10 exercices en un devoir : une assignation par exercice, toutes du même envoi. */
export class AssignExerciseBatch {
  static readonly MAX_EXERCISES = 10
  /** Une liste plus longue que cela n'est pas une sélection : elle n'est pas lue. */
  static readonly MAX_SUBMITTED = 50

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Refus : not_found (classe), forbidden (droits, classe archivée), invalid ({ base: ["invalid_count"] } hors de 1 à 10,
   * { base: ["unknown_exercise"] }, { weekdays: ["blank"] } sans jour de séance), conflict { base: ["other_level" | "due_changed"] }.
   * Un refus n'écrit rien.
   */
  async call(input: Input): Promise<Result<SentExerciseBatch>> {
    const { actor, classroomPublicId, expectedDueOn = null } = input
    const classroom = await this.#deps.classrooms.findByPublicId({ publicId: classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = this.#deps.policy.call({ actor, classroom })
    if (!allowed.ok) return allowed

    const keys = keysOf(input.exercisePublicIds)
    if (keys === null || keys.length < 1 || keys.length > AssignExerciseBatch.MAX_EXERCISES) {
      return failure("invalid", { base: ["invalid_count"] })
    }

    let weekdays: readonly number[] | null = null
    if (input.weekdays !== undefined && input.weekdays !== null) {
      const canSetDays = this.#deps.sessionDaysPolicy.call({ actor, classroom })
      if (!canSetDays.ok) return canSetDays
      const dto = new SessionDaysInput({ classroomPublicId, weekdays: input.weekdays })
      if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
      weekdays = dto.weekdays
    }

    const assignables = await this.#readableAssignables(classroom, keys)
    if (!assignables.ok) return assignables

    return this.#send({ actor: author(actor), classroom, assignables: assignables.value, weekdays, expectedDueOn })
  }

  /** Chaque exercice : publié, parents publiés (ADR-0035), du niveau de la classe (UDR-0013). */
  async #readableAssignables(classroom: Classroom, keys: readonly string[]): Promise<Result<Assignable[]>> {
    const resolved: ResolvedAssignable[] = []
    let unknown = false
    for (const key of keys) {
      const found = await this.#deps.assignments.resolveAssignable({ type: "Exercise", key })
      if (found?.isReadable) resolved.push(found)
      else unknown = true
    }
    if (unknown) return failure("invalid", { base: ["unknown_exercise"] })
    const audience = new LevelAudience({ pairs: [[classroom.levelId, classroom.seriesId]] })
    if (!resolved.every(({ courseLevel }) => audience.covers(courseLevel))) return failure("conflict", { base: ["other_level"] })

    return success(resolved.map(({ assignable }) => assignable))
  }

  #send({ actor, classroom, assignables, weekdays, expectedDueOn }: Sending): Promise<Result<SentExerciseBatch>> {
    const { sessionDays, assignments, transaction, clock, pushPass } = this.#deps
    const now = clock.now()
    const batchPublicId = newPublicId()

    return refusable(async () => {
      const { created, skipped } = await transaction.call(async () => {
        const dueOn = await this.#dueOnFor(actor, classroom, toCalendarDate(now), weekdays)
        if (expectedDueOn !== null && expectedDueOn !== dueOn) {
          throw new Refused(failure("conflict", { base: ["due_changed"] }))
        }
        const kept =
          weekdays === null || (await sessionDays.replace({ teacherId: actor.userId, classroomId: classroom.id, weekdays, at: now }))
        if (!kept) throw new Refused(failure("forbidden"))

        const written = await assignments.createBatch({
          assignments: assignables.map((assignable) => ({
            classroomId: classroom.id,
            assignable,
            status: "active" as const,
            assignedById: actor.userId,
            assignedAt: now,
            archivedAt: null,
            dueOn,
            batchPublicId,
          })),
        })
        if (!written.ok) throw new Refused(written)
        // Un envoi entièrement écarté ne change pas les jours saisis dans la confirmation.
        if (weekdays !== null && written.value.created.length === 0) {
          throw new Refused(success({ classroom, created: [], skipped: written.value.skipped }))
        }
        return written.value
      })
      if (created.length > 0) {
        await pushPass.request()
        await this.#logSent(actor, classroom, batchPublicId, created.length, now)
      }
      return success({ classroom, created, skipped })
    })
  }

  /**
   * UDR enseignant §3.13 : un enseignant sans jours pour la classe ne reçoit pas d'échéance muette, il les donne en assignant un
   * exercice. L'équipe, que la policy des jours refuse, envoie sans échéance (ADR-0072 §4.3).
   */
  async #dueOnFor(
    actor: Actor,
    classroom: Classroom,
    today: CalendarDate,
    weekdays: readonly number[] | null,
  ): Promise<CalendarDate | null> {
    const days =
      weekdays === null
        ? await this.#deps.sessionDays.for({ teacherId: actor.userId, classroomId: classroom.id })
        : new SessionDays({ weekdays })
    const isTeacher = this.#deps.sessionDaysPolicy.call({ actor, classroom }).ok
    if (isTeacher && days.isNone) throw new Refused(failure("invalid", { weekdays: ["blank"] }))
    return days.nextAfter(today)
  }

  /**
   * Un assignment_created par classe (clé assign:<envoi>:<classe>), et le premier geste du jour de l'enseignant. Le journal ne fait
   * jamais échouer l'envoi : le retour de record n'est pas lu.
   */
  async #logSent(actor: Actor, classroom: Classroom, batchPublicId: string, count: number, now: Date): Promise<void> {
    await this.#deps.eventLog.record({
      event: new Event({
        name: "assignment_created",
        userId: actor.userId,
        role: actor.role,
        schoolId: classroom.schoolId,
        classroomId: classroom.id,
        occurredAt: now,
        dedupKey: `assign:${batchPublicId}:${classroom.id}`,
        properties: { exercises: count },
      }),
    })
    if (!actor.isTeacher) return
    await this.#deps.eventLog.record({
      event: Event.activeDay({ userId: actor.userId, role: "teacher", schoolId: classroom.schoolId, at: now }),
    })
  }
}

/** Sans doublon, dans l'ordre reçu ; null si ce n'est pas une liste, ou si elle est trop longue. */
function keysOf(submitted: unknown): string[] | null {
  if (!Array.isArray(submitted) || submitted.length > AssignExerciseBatch.MAX_SUBMITTED) return null
  const keys = submitted.filter((value): value is string => typeof value === "string").map(strip)
  return [...new Set(keys.filter((key) => key !== ""))]
}
