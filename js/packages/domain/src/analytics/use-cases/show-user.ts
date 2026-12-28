import type { Actor } from "../../identity/entities/actor.ts"
import type { CalendarDate } from "../../shared/calendar-date.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { UserInterview } from "../entities/user-interview.ts"
import type { UserUsage } from "../entities/user-usage.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { UserInterviewPort } from "../ports/user-interview-port.ts"
import type { UserUsageEvent, UserUsageReadPort } from "../ports/user-usage-read-port.ts"

const EVENTS = 30

export type ShowUserValue = {
  readonly usage: UserUsage
  readonly interview: UserInterview | null
  readonly events: readonly UserUsageEvent[]
  readonly measuredSince: CalendarDate | null
  readonly editorName: string | null
  readonly viewerName: string | null
}

type Ports = {
  users: Pick<UserUsageReadPort, "find" | "recentEvents" | "measuredSince">
  interviews: Pick<UserInterviewPort, "find">
  /** id → prénom ; un identifiant null ou inconnu est absent. */
  names: { firstNames(ids: readonly (number | null)[]): Promise<ReadonlyMap<number, string | null>> }
  policy: ReadCockpitPolicy
}

/** La fiche d'une personne : chiffres, suivi, faits récents. */
export class ShowUser {
  static readonly EVENTS = EVENTS
  readonly #ports: Ports

  constructor(ports: Ports) {
    this.#ports = ports
  }

  /** forbidden | not_found (inconnue, anonymisée, équipe). */
  async call(input: { actor: Actor | null; publicId: string; today: CalendarDate }): Promise<Result<ShowUserValue>> {
    const { actor, publicId, today } = input
    const { users, interviews, names, policy } = this.#ports
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const usage = await users.find({ publicId, today })
    if (!usage) return failure("not_found")

    const interview = await interviews.find({ userId: usage.userId })
    const editorId = interview?.updatedById ?? null
    const viewerId = actor?.userId ?? null
    const firstNames = await names.firstNames([editorId, viewerId])
    const nameOf = (id: number | null) => (id === null ? null : (firstNames.get(id) ?? null))
    return success({
      usage,
      interview,
      events: await users.recentEvents({ userId: usage.userId, limit: EVENTS }),
      measuredSince: await users.measuredSince(),
      editorName: nameOf(editorId),
      viewerName: nameOf(viewerId),
    })
  }
}
