import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { FeatureUsageReadPort } from "@lnclass/domain/analytics/ports/feature-usage-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { FeatureUsageQuery } from "../queries/feature-usage-query.ts"

type Segment = "students" | "teachers"
type Period = { from: CalendarDate; to: CalendarDate }

/** Relaie l'usage des fonctionnalités à sa requête. */
export class FeatureUsageReadRepository implements FeatureUsageReadPort {
  readonly #query: Pick<FeatureUsageQuery, keyof FeatureUsageReadPort>

  constructor({ query = new FeatureUsageQuery() }: { query?: Pick<FeatureUsageQuery, keyof FeatureUsageReadPort> } = {}) {
    this.#query = query
  }

  adoption({ segment, from, to }: Period & { segment: Segment }): ReturnType<FeatureUsageReadPort["adoption"]> {
    return this.#query.adoption({ segment, from, to })
  }

  retentionS4({ segment, week }: { segment: Segment; week: SchoolWeek }): ReturnType<FeatureUsageReadPort["retentionS4"]> {
    return this.#query.retentionS4({ segment, week })
  }

  interest({ from, to }: Period): ReturnType<FeatureUsageReadPort["interest"]> {
    return this.#query.interest({ from, to })
  }
}
