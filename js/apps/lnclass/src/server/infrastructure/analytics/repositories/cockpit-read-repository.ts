import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { CockpitReadPort } from "@lnclass/domain/analytics/ports/cockpit-read-port"
import { CockpitQuery } from "../queries/cockpit-query.ts"

type Weeks = { weeks: readonly SchoolWeek[] }

/** Relaie les leviers du Cockpit à leur requête. */
export class CockpitReadRepository implements CockpitReadPort {
  readonly #query: Pick<CockpitQuery, keyof CockpitReadPort>

  constructor({ query = new CockpitQuery() }: { query?: Pick<CockpitQuery, keyof CockpitReadPort> } = {}) {
    this.#query = query
  }

  activation({ weeks }: Weeks): ReturnType<CockpitReadPort["activation"]> {
    return this.#query.activation({ weeks })
  }

  retention({ weeks }: Weeks): ReturnType<CockpitReadPort["retention"]> {
    return this.#query.retention({ weeks })
  }

  activeClasses({ weeks }: Weeks): ReturnType<CockpitReadPort["activeClasses"]> {
    return this.#query.activeClasses({ weeks })
  }

  inflow({ week }: { week: SchoolWeek }): ReturnType<CockpitReadPort["inflow"]> {
    return this.#query.inflow({ week })
  }
}
