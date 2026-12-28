import type { OverviewReadPort } from "@lnclass/domain/health/ports/overview-read-port"
import { Overview } from "#server/infrastructure/health/queries/overview.ts"

/** Adaptateur unique de OverviewReadPort : délègue la lecture à la requête. */
export class OverviewReadRepository implements OverviewReadPort {
  readonly #query: Pick<Overview, "call">

  constructor({ query = new Overview() }: { query?: Pick<Overview, "call"> } = {}) {
    this.#query = query
  }

  facts({ since }: { since: Date }): ReturnType<OverviewReadPort["facts"]> {
    return this.#query.call({ since })
  }
}
