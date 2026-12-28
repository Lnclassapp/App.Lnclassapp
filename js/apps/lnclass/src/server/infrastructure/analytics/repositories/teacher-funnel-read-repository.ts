import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { TeacherFunnelReadPort } from "@lnclass/domain/analytics/ports/teacher-funnel-read-port"
import { TeacherFunnelQuery } from "../queries/teacher-funnel-query.ts"

/** Relaie l'entonnoir des enseignants à sa requête. */
export class TeacherFunnelReadRepository implements TeacherFunnelReadPort {
  readonly #query: Pick<TeacherFunnelQuery, "funnel">

  constructor({ query = new TeacherFunnelQuery() }: { query?: Pick<TeacherFunnelQuery, "funnel"> } = {}) {
    this.#query = query
  }

  funnel({ week }: { week: SchoolWeek }): ReturnType<TeacherFunnelReadPort["funnel"]> {
    return this.#query.funnel({ week })
  }
}
