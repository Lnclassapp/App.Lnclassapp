import type { AarrrFilters, AarrrReadPort } from "@lnclass/domain/analytics/ports/aarrr-read-port"
import { AarrrQuery } from "../queries/aarrr-query.ts"

/** Relaie l'entonnoir des élèves à sa requête. */
export class AarrrReadRepository implements AarrrReadPort {
  readonly #aarrr: Pick<AarrrQuery, "funnel">

  constructor({ aarrr = new AarrrQuery() }: { aarrr?: Pick<AarrrQuery, "funnel"> } = {}) {
    this.#aarrr = aarrr
  }

  funnel({ from, to, schoolId = null, classroomId = null }: AarrrFilters): ReturnType<AarrrReadPort["funnel"]> {
    return this.#aarrr.funnel({ from, to, schoolId, classroomId })
  }
}
