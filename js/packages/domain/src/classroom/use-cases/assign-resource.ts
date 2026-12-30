import { LevelAudience } from "../../catalog/entities/level-audience.ts"
import type { PushPassPort } from "../../communication/ports/push-pass-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { AssignmentInput } from "../dtos/assignment-input.ts"
import type { Assignable } from "../entities/assignable.ts"
import type { Assignment } from "../entities/assignment.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { AssignPolicy } from "../policies/assign-policy.ts"
import type { SetSessionDaysPolicy } from "../policies/set-session-days-policy.ts"
import type { AssignmentRepositoryPort } from "../ports/assignment-repository-port.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { SessionDaysRepositoryPort } from "../ports/session-days-repository-port.ts"
import { author, Refused, refusable } from "./support.ts"

/** La classe accompagne l'assignation : l'écran nomme la ressource et la classe. */
export type AssignedResource = { readonly assignment: Assignment; readonly classroom: Classroom }

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  assignments: AssignmentRepositoryPort
  sessionDays: SessionDaysRepositoryPort
  transaction: TransactionPort
  policy: AssignPolicy
  sessionDaysPolicy: SetSessionDaysPolicy
  clock: Clock
  /** Demandé après une assignation écrite : « Exercice assigné » part tout de suite (ADR-0147). */
  pushPass: PushPassPort
}

type Weekdays = readonly number[] | null

export class AssignResource {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * dto.weekdays non null : l'étape « Quels jours ? » est remplie (ADR-0072 §4.3). Refus : not_found (classe, ou ressource absente ou
   * non lisible), forbidden (y compris des jours envoyés par qui n'en a pas), invalid (type, aucun jour coché ou connu d'un enseignant),
   * conflict { base: ["already_assigned" | "other_level"] }.
   */
  async call({ actor, dto }: { actor: Actor | null; dto: AssignmentInput }): Promise<Result<AssignedResource>> {
    const { classrooms, assignments, policy, sessionDaysPolicy } = this.#deps
    const classroom = await classrooms.findByPublicId({ publicId: dto.classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    // Les jours écrits sont toujours ceux de l'acteur : l'équipe n'en a pas et n'écrit pas ceux d'un enseignant.
    if (dto.weekdays !== null) {
      const daysAllowed = sessionDaysPolicy.call({ actor, classroom })
      if (!daysAllowed.ok) return daysAllowed
    }
    // Un contenu non publié, ou dont un parent ne l'est plus, ne s'assigne pas (ADR-0035).
    const resolved = await assignments.resolveAssignable({ type: dto.assignableType, key: dto.assignableKey })
    if (!resolved?.isReadable) return failure("not_found")
    // UDR-0013 : la règle de lecture de l'élève ; un contenu d'un autre niveau ne s'assigne pas.
    const audience = new LevelAudience({ pairs: [[classroom.levelId, classroom.seriesId]] })
    if (!audience.covers(resolved.courseLevel)) return failure("conflict", { base: ["other_level"] })

    return this.#create(author(actor), classroom, resolved.assignable, dto.weekdays)
  }

  /** L'index partiel actif tranche une concurrence perdue : le repository la traduit aussi en conflict. */
  async #create(actor: Actor, classroom: Classroom, assignable: Assignable, weekdays: Weekdays): Promise<Result<AssignedResource>> {
    const { assignments, sessionDays, transaction, clock, pushPass } = this.#deps
    if (await assignments.activeFor({ classroomId: classroom.id, assignable })) {
      return failure("conflict", { base: ["already_assigned"] })
    }

    const now = clock.now()
    return refusable(async () => {
      const assignment = await transaction.call(async () => {
        await this.#requireDays(actor, classroom, weekdays)
        const kept =
          weekdays === null || (await sessionDays.replace({ teacherId: actor.userId, classroomId: classroom.id, weekdays, at: now }))
        if (!kept) throw new Refused(failure("forbidden"))

        // Annule les jours écrits quand l'assignation est refusée à l'écriture.
        const written = await this.#write(actor, classroom, assignable, now)
        if (!written.ok) throw new Refused(written)
        return written.value
      })
      await pushPass.request()
      return success({ assignment, classroom })
    })
  }

  /**
   * UDR enseignant §3.13 : un enseignant sans jours pour la classe n'assigne qu'avec au moins un jour, même par un envoi qui contourne la
   * fenêtre (champ absent). L'équipe, que la policy des jours refuse, assigne sans échéance (ADR-0072 §4.3).
   */
  async #requireDays(actor: Actor, classroom: Classroom, weekdays: Weekdays): Promise<void> {
    if (weekdays !== null || !this.#deps.sessionDaysPolicy.call({ actor, classroom }).ok) return
    const days = await this.#deps.sessionDays.for({ teacherId: actor.userId, classroomId: classroom.id })
    if (days.isNone) throw new Refused(failure("invalid", { weekdays: ["blank"] }))
  }

  /** L'échéance est figée ici, jamais recalculée : la date d'Abidjan, null sans jours (ADR-0072 §4.3). */
  async #write(actor: Actor, classroom: Classroom, assignable: Assignable, now: Date): Promise<Result<Assignment>> {
    const days = await this.#deps.sessionDays.for({ teacherId: actor.userId, classroomId: classroom.id })
    return this.#deps.assignments.create({
      assignment: {
        classroomId: classroom.id,
        assignable,
        status: "active",
        assignedById: actor.userId,
        assignedAt: now,
        archivedAt: null,
        dueOn: days.nextAfter(toCalendarDate(now)),
      },
    })
  }
}
