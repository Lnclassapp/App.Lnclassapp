import { createHash } from "node:crypto"
import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Event } from "../entities/event.ts"
import type { RecordUsagePolicy } from "../policies/record-usage-policy.ts"
import type { EventLogPort } from "../ports/event-log-port.ts"

const OBJECTS: readonly string[] = ["assignment", "student"]

/** Une consultation (suivi d'un devoir ou fiche d'un élève) par un enseignant ou une direction, une fois par objet et par jour. */
export class RecordView {
  static readonly OBJECTS = OBJECTS
  readonly #eventLog: EventLogPort
  readonly #policy: RecordUsagePolicy
  readonly #clock: Clock

  constructor({ eventLog, policy, clock }: { eventLog: EventLogPort; policy: RecordUsagePolicy; clock: Clock }) {
    this.#eventLog = eventLog
    this.#policy = policy
    this.#clock = clock
  }

  /**
   * objectId : l'identifiant public de l'objet, haché dans la clé, jamais une propriété ; assignmentId : l'identifiant interne du
   * devoir (croisable avec reminder_sent). true : écrit ou déjà écrit ; false : rien à écrire (l'équipe, par exemple), la page reste lue.
   */
  async call(input: {
    actor: Actor | null
    object: string
    objectId: string
    classroomId?: number | null
    assignmentId?: number | null
  }): Promise<Result<boolean>> {
    const { actor, object, objectId, classroomId = null, assignmentId = null } = input
    if (!OBJECTS.includes(object)) return failure("invalid", { object: ["inclusion"] })
    if (!actor || !this.#policy.call({ actor }).ok) return success(false)

    const now = this.#clock.now()
    const fingerprint = createHash("sha256")
      .update(`${actor.userId}:${object}:${objectId}:${toCalendarDate(now)}`)
      .digest("hex")
    // Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la consultation continue.
    await this.#eventLog.record({
      event: new Event({
        name: "followup_viewed",
        userId: actor.userId,
        role: actor.role,
        schoolId: actor.schoolId,
        classroomId,
        occurredAt: now,
        dedupKey: `view:${fingerprint}`,
        // Une fiche d'élève ne porte que l'objet : jamais d'identifiant d'élève.
        properties: object === "assignment" && assignmentId !== null ? { object, assignment_id: assignmentId } : { object },
      }),
    })
    return success(true)
  }
}
