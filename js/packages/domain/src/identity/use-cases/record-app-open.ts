import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { ErrorReporterPort } from "../../communication/ports/error-reporter-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { RecordAppOpenPolicy } from "../policies/record-app-open-policy.ts"
import type { AppChannel, UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  policy: RecordAppOpenPolicy
  clock: Clock
  reporter: ErrorReporterPort
  /** Vrai pour une panne du stockage, avalée (isWriteFailure, nommé par l'appelant). Toute autre erreur est un bogue et remonte. */
  isRecoverable: (error: unknown) => boolean
  eventLog: EventLogPort
}

/** Date la dernière ouverture de l'app installée par un élève ou un enseignant (ADR-0082). */
export class RecordAppOpen {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * L'acteur ne marque que son propre compte. → true : ouverture datée ; false : panne signalée | forbidden (ni élève ni
   * enseignant : rien n'est écrit ; un refus n'est pas une erreur, il n'est pas signalé)
   */
  async call({ actor, channel = "pwa" }: { actor: Actor | null; channel?: AppChannel }): Promise<Result<boolean>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    return success(await this.#mark(present(actor), channel))
  }

  async #mark(actor: Actor, channel: AppChannel): Promise<boolean> {
    const { users, clock, reporter, isRecoverable } = this.#deps
    try {
      const now = clock.now()
      const marked = await users.markAppOpened({ userId: actor.userId, at: now, channel })
      await this.#logOpen(actor, channel, now)
      return marked
    } catch (error) {
      if (!isRecoverable(error)) throw error
      // Une panne du stockage ne bloque jamais l'accueil (ADR-0082 §4.3) : elle est signalée, l'ouverture n'est pas datée.
      reporter.report(error, { handled: true, context: { user_id: actor.userId } })
      return false
    }
  }

  /** Un fait par compte, canal et jour d'Abidjan ; un échec du journal n'est pas une erreur (l'adaptateur le signale). */
  async #logOpen({ userId, role, schoolId }: Actor, channel: AppChannel, now: Date): Promise<void> {
    const name = channel === "pwa" ? "app" : channel
    await this.#deps.eventLog.record({
      event: new Event({
        name: "app_opened",
        userId,
        role,
        schoolId,
        occurredAt: now,
        properties: { channel: name },
        dedupKey: `open:${userId}:${name}:${toCalendarDate(now)}`,
      }),
    })
  }
}
