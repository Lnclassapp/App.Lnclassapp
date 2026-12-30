import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { ReadPublishedPolicy } from "../../catalog/policies/read-published-policy.ts"
import type { ErrorReporterPort } from "../../communication/ports/error-reporter-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { EssentialReadRepositoryPort } from "../ports/essential-read-repository-port.ts"

/** Une fiche de catalog ; courseId absent : une notion sans cours connu. */
export type ReadEssential = { readonly id: number; readonly isReadableChainPublished: boolean; readonly courseId?: number | null }

type Dependencies = {
  reads: EssentialReadRepositoryPort
  /** La règle de lecture de la fiche, rejouée ici (ADR-0028). */
  policy: Pick<ReadPublishedPolicy, "call">
  reporter: ErrorReporterPort
  /** Vrai pour une panne du stockage, avalée (isWriteFailure et ses pareils, nommés par l'appelant). Toute autre erreur est un bogue et remonte. */
  isRecoverable: (error: unknown) => boolean
  clock: Clock
  eventLog?: Pick<EventLogPort, "record"> | null
}

export class RecordEssentialRead {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → true : lecture retenue | false : acteur autre qu'un élève, ou panne signalée | not_found | forbidden */
  async call({ actor, essential }: { actor: Actor | null; essential: ReadEssential }): Promise<Result<boolean>> {
    const allowed = this.#deps.policy.call({ actor, content: essential })
    if (!allowed.ok) return allowed
    if (!actor?.isStudent) return success(false)

    try {
      const now = this.#deps.clock.now()
      const recorded = await this.#deps.reads.record({ studentId: actor.userId, essentialId: essential.id, at: now })
      if (recorded) await this.#logRead(actor, essential, now)
      return success(recorded)
    } catch (error) {
      if (!this.#deps.isRecoverable(error)) throw error
      // La fiche s'affiche quand même (ADR-0090 §4.1) : la panne est signalée, la lecture n'est pas retenue.
      this.#deps.reporter.report(error, { handled: true, context: { essential_id: essential.id, student_id: actor.userId } })
      return success(false)
    }
  }

  /** lesson_read : première lecture seulement (clé read:<élève>:<notion>) ; active_day : un par jour d'Abidjan. */
  async #logRead(actor: Actor, { id, courseId }: ReadEssential, now: Date): Promise<void> {
    const log = this.#deps.eventLog
    if (!log) return

    const who = { userId: actor.userId, role: "student", schoolId: actor.schoolId } as const
    await log.record({
      event: new Event({
        ...who,
        name: "lesson_read",
        occurredAt: now,
        dedupKey: `read:${actor.userId}:${id}`,
        properties: courseId === undefined ? {} : { course_id: courseId },
      }),
    })
    await log.record({ event: Event.activeDay({ ...who, at: now }) })
  }
}
