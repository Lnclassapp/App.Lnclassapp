import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Event } from "../entities/event.ts"
import type { RecordUsagePolicy } from "../policies/record-usage-policy.ts"
import type { EventLogPort } from "../ports/event-log-port.ts"

const KINDS: readonly string[] = ["classroom", "school"]
const CHANNEL = "whatsapp"

/** Un lien sortant vers WhatsApp, écrit avant la redirection ; la destination n'entre jamais ici. */
export class RecordOutboundShare {
  static readonly KINDS = KINDS
  static readonly CHANNEL = CHANNEL
  readonly #eventLog: EventLogPort
  readonly #policy: RecordUsagePolicy
  readonly #clock: Clock

  constructor({ eventLog, policy, clock }: { eventLog: EventLogPort; policy: RecordUsagePolicy; clock: Clock }) {
    this.#eventLog = eventLog
    this.#policy = policy
    this.#clock = clock
  }

  /** Relance « les N sur WhatsApp » : l'enseignant seul. Pas de clé d'unicité : chaque relance compte. */
  async reminder(input: { actor: Actor | null; assignmentId: number; count: number; classroomId: number | null }): Promise<Result<true>> {
    const { actor, assignmentId, count, classroomId } = input
    if (!actor?.isTeacher || !this.#policy.call({ actor }).ok) return failure("forbidden")

    return this.#write(
      new Event({
        name: "reminder_sent",
        userId: actor.userId,
        role: "teacher",
        schoolId: actor.schoolId,
        classroomId,
        occurredAt: this.#clock.now(),
        properties: { assignment_id: assignmentId, count, channel: CHANNEL },
      }),
    )
  }

  /** Partage du lien de la classe ou de l'établissement : enseignant et direction ; l'équipe passe sans rien écrire. */
  async link(input: { actor: Actor | null; kind: string; classroomId?: number | null }): Promise<Result<true>> {
    const { actor, kind, classroomId = null } = input
    if (!KINDS.includes(kind)) return failure("invalid", { kind: ["inclusion"] })
    if (actor?.isTeam) return success(true)
    if (!actor || !this.#policy.call({ actor }).ok) return failure("forbidden")

    const { userId, role, schoolId } = actor
    return this.#write(Event.linkShared({ userId, role, schoolId, kind, channel: CHANNEL, at: this.#clock.now(), classroomId }))
  }

  /** Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la redirection continue. */
  async #write(event: Event): Promise<Result<true>> {
    await this.#eventLog.record({ event })
    return success(true)
  }
}
