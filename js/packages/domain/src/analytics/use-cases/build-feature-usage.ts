import type { Actor } from "../../identity/entities/actor.ts"
import { addDays } from "../../shared/calendar-date.ts"
import { type Result, success } from "../../shared/result.ts"
import { Definitions } from "../entities/definitions.ts"
import { Door } from "../entities/door.ts"
import { Feature } from "../entities/feature.ts"
import { FeatureUsage, type FeatureUsageRow, type FeatureUsageSegment } from "../entities/feature-usage.ts"
import { FeatureVerdict } from "../entities/feature-verdict.ts"
import type { SchoolWeek } from "../entities/school-week.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { FeatureAdoption, FeatureUsageReadPort } from "../ports/feature-usage-read-port.ts"

const PERIOD_DAYS = 30

function toRow(feature: Feature, { users, base, activeDays }: FeatureAdoption, retention: number | null): FeatureUsageRow {
  const adoption = Definitions.rate(users, base)
  return { feature, users, base, adoption, activeDays, retention, verdict: FeatureVerdict.call({ adoption, retention, base }) }
}

/** L'usage des fonctionnalités d'un segment sur les 30 jours qui finissent au dimanche de la semaine choisie. */
export class BuildFeatureUsage {
  static readonly PERIOD_DAYS = PERIOD_DAYS
  readonly #usage: FeatureUsageReadPort
  readonly #policy: ReadCockpitPolicy

  constructor({ usage, policy }: { usage: FeatureUsageReadPort; policy: ReadCockpitPolicy }) {
    this.#usage = usage
    this.#policy = policy
  }

  async call(input: { actor: Actor | null; segment: FeatureUsageSegment; week: SchoolWeek }): Promise<Result<FeatureUsage>> {
    const { segment, week } = input
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const to = week.sunday
    const from = addDays(to, 1 - PERIOD_DAYS)
    const adoption = await this.#usage.adoption({ segment, from, to })
    const retention = await this.#usage.retentionS4({ segment, week })
    const interest = await this.#usage.interest({ from, to })
    const rows = Feature.ALL.map((feature) => toRow(feature, adoption[feature], retention[feature]))
    const doors = Door.ALL.map((door) => ({ door, count: interest[door] }))
    return success(new FeatureUsage({ segment, from, to, rows, doors }))
  }
}
