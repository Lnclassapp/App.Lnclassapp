import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import { ShareChannel } from "../entities/share-channel.ts"
import type { InviteColleaguePolicy } from "../policies/invite-colleague-policy.ts"
import type { ReferralRepositoryPort } from "../ports/referral-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  referrals: ReferralRepositoryPort
  schools: SchoolRepositoryPort
  policy: InviteColleaguePolicy
  clock: Clock
  eventLog: EventLogPort
}

/** L'enseignant partage son lien d'invitation : le partage est compté par canal (ADR-0063). */
export class RecordReferralShare {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden (pas d'établissement actif, pas de jeton) | invalid (canal inconnu) */
  async call({ actor, channel }: { actor: Actor | null; channel: string | null }): Promise<Result> {
    const { referrals, schools, policy, clock } = this.#deps
    const schoolId = actor?.schoolId ?? null
    const school = schoolId === null ? null : await schools.findById({ id: schoolId })
    const allowed = policy.call({ actor, school })
    if (!allowed.ok) return allowed

    const { userId } = present(actor)
    // Sans jeton (enseignant sans profil), il n'y a pas de lien à partager : rien n'est compté.
    if ((await referrals.referralTokenFor({ userId })) === null) return failure("forbidden")
    if (!ShareChannel.isValid(channel)) return failure("invalid", { channel: ["inclusion"] })

    const recorded = await referrals.recordShare({ userId, channel, at: clock.now() })
    if (recorded.ok) await this.#logShare(userId, schoolId, channel)
    return recorded
  }

  /** Pas de clé d'unicité : chaque clic compte. Le journal ne fait jamais échouer le partage (retour de record non lu). */
  async #logShare(userId: number, schoolId: number | null, channel: string): Promise<void> {
    const { eventLog, clock } = this.#deps
    await eventLog.record({
      event: new Event({ name: "share_clicked", userId, role: "teacher", schoolId, occurredAt: clock.now(), properties: { channel } }),
    })
  }
}
