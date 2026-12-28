import type { UserUsageReadPort } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import { UserUsageQuery } from "../queries/user-usage-query.ts"

type Input<M extends keyof UserUsageReadPort> = Parameters<UserUsageReadPort[M]>[0]
type Output<M extends keyof UserUsageReadPort> = ReturnType<UserUsageReadPort[M]>

/** Relaie l'onglet « Utilisateurs » du Cockpit à sa requête, avec les tailles par défaut du port. */
export class UserUsageReadRepository implements UserUsageReadPort {
  readonly #query: Pick<UserUsageQuery, keyof UserUsageReadPort>

  constructor({ query = new UserUsageQuery() }: { query?: Pick<UserUsageQuery, keyof UserUsageReadPort> } = {}) {
    this.#query = query
  }

  page({ role, filters, page, today, per = 50 }: Input<"page">): Output<"page"> {
    return this.#query.page({ role, filters, page, today, per })
  }

  find({ publicId, today }: Input<"find">): Output<"find"> {
    return this.#query.find({ publicId, today })
  }

  recentEvents({ userId, limit = 30 }: Input<"recentEvents">): Output<"recentEvents"> {
    return this.#query.recentEvents({ userId, limit })
  }

  callCandidates({ role, today, perReason = 50 }: Input<"callCandidates">): Output<"callCandidates"> {
    return this.#query.callCandidates({ role, today, perReason })
  }

  schools({ role }: Input<"schools">): Output<"schools"> {
    return this.#query.schools({ role })
  }

  classrooms({ schoolPublicId }: Input<"classrooms">): Output<"classrooms"> {
    return this.#query.classrooms({ schoolPublicId })
  }

  measuredSince(): Output<"measuredSince"> {
    return this.#query.measuredSince()
  }
}
