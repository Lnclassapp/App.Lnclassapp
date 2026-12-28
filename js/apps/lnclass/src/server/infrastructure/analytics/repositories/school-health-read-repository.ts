import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { SchoolHealthReadPort } from "@lnclass/domain/analytics/ports/school-health-read-port"
import { SchoolHealthQuery } from "../queries/school-health-query.ts"

/** Relaie la santé des établissements à sa requête. */
export class SchoolHealthReadRepository implements SchoolHealthReadPort {
  readonly #query: Pick<SchoolHealthQuery, "call">

  constructor({ query = new SchoolHealthQuery() }: { query?: Pick<SchoolHealthQuery, "call"> } = {}) {
    this.#query = query
  }

  schools({ week }: { week: SchoolWeek }): ReturnType<SchoolHealthReadPort["schools"]> {
    return this.#query.call({ week })
  }
}
