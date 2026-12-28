import type { ReadCockpitPolicy } from "../../analytics/policies/read-cockpit-policy.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { type Result, success } from "../../shared/result.ts"
import { Overview } from "../entities/overview.ts"
import type { OverviewReadPort } from "../ports/overview-read-port.ts"

const HOUR_MS = 3_600_000

/** L'écran « Support et santé » : sept jours de mesures, pour l'équipe seule (ADR-0155 §4.4). */
export class ReadOverview {
  static readonly WINDOW_MS = 7 * 24 * HOUR_MS
  readonly #overview: OverviewReadPort
  readonly #policy: ReadCockpitPolicy

  constructor({ overview, policy }: { overview: OverviewReadPort; policy: ReadCockpitPolicy }) {
    this.#overview = overview
    this.#policy = policy
  }

  /** La fenêtre commence à l'heure pleine d'il y a sept jours (le grain des mesures). → forbidden */
  async call({ actor, now = new Date() }: { actor: Actor | null; now?: Date }): Promise<Result<Overview>> {
    const denied = this.#policy.call({ actor })
    if (!denied.ok) return denied

    const since = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS - ReadOverview.WINDOW_MS)
    return success(new Overview({ now, since, ...(await this.#overview.facts({ since })) }))
  }
}
