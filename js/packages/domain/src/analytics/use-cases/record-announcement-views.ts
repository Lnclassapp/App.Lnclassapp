import { createHash } from "node:crypto"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Event } from "../entities/event.ts"
import type { RecordOwnUsagePolicy } from "../policies/record-own-usage-policy.ts"
import type { EventLogPort } from "../ports/event-log-port.ts"

const NAME = "announcement_viewed"
/** Un public_id est un base58 de 14 signes : tout autre texte n'est pas une annonce et n'entre pas dans le journal. */
const PUBLIC_ID = /^[A-Za-z0-9]{10,20}$/

/** Une carte affichée (InboxQuery) : audio, sa présence ; dismissed, masquée par le lecteur. */
export type AnnouncementViewCard = { readonly publicId: string | null; readonly audio: boolean; readonly dismissed: boolean }

/** La première ouverture d'une annonce, une fois par annonce et par lecteur. */
export class RecordAnnouncementViews {
  readonly #eventLog: EventLogPort
  readonly #policy: RecordOwnUsagePolicy
  readonly #clock: Clock

  constructor({ eventLog, policy, clock }: { eventLog: EventLogPort; policy: RecordOwnUsagePolicy; clock: Clock }) {
    this.#eventLog = eventLog
    this.#policy = policy
    this.#clock = clock
  }

  /** Rend le nombre de cartes lues ; une annonce masquée par le lecteur n'est pas ouverte. */
  async call({ actor, cards }: { actor: Actor | null; cards: readonly AnnouncementViewCard[] }): Promise<Result<number>> {
    const allowed = this.#policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const now = this.#clock.now()
    const shown = cards.filter((card) => !card.dismissed && PUBLIC_ID.test(card.publicId ?? ""))
    // Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la page continue.
    for (const { publicId, audio } of shown) {
      // La clé est une empreinte : aucun identifiant public dans la clé ni dans les propriétés.
      const digest = createHash("sha256").update(`${NAME}:${publicId}:${actor.userId}`).digest("hex")
      const event = new Event({
        name: NAME,
        userId: actor.userId,
        role: actor.role,
        schoolId: actor.schoolId,
        occurredAt: now,
        dedupKey: `ann:${digest}`,
        properties: { has_audio: audio },
      })
      await this.#eventLog.record({ event })
    }
    return success(shown.length)
  }
}
