import { CohortRetention } from "@lnclass/domain/analytics/entities/cohort-retention"
import type { RetentionReadPort } from "@lnclass/domain/analytics/ports/retention-read-port"
import { WeeklyRetentionQuery } from "../queries/weekly-retention-query.ts"

type Input = Parameters<RetentionReadPort["cohorts"]>[0]

/** Rétention par cohorte hebdomadaire d'inscription : les lignes de la requête deviennent des entités, rangées par segment. */
export class RetentionReadRepository implements RetentionReadPort {
  readonly #query: Pick<WeeklyRetentionQuery, "cohorts">

  constructor({ query = new WeeklyRetentionQuery() }: { query?: Pick<WeeklyRetentionQuery, "cohorts"> } = {}) {
    this.#query = query
  }

  async cohorts({ population, asOf, split = "all" }: Input): Promise<Map<string | null, CohortRetention[]>> {
    const rows = await this.#query.cohorts({ population, asOf, split })
    const segments = Map.groupBy(rows, (row) => row.segment)
    return new Map(
      [...segments].map(([segment, cohorts]) => [
        segment,
        cohorts
          .sort((a, b) => (a.cohort < b.cohort ? -1 : 1))
          .map(({ cohort, size, steps }) => new CohortRetention({ monday: cohort, size, actives: steps })),
      ]),
    )
  }
}
