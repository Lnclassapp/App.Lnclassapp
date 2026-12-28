import type { Actor } from "../../identity/entities/actor.ts"
import type { CalendarDate } from "../../shared/calendar-date.ts"
import { type Result, success } from "../../shared/result.ts"
import { CallList, type CallListEntry } from "../entities/call-list.ts"
import { SchoolWeek } from "../entities/school-week.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { UserUsageReadPort, UserUsageRole } from "../ports/user-usage-read-port.ts"

export type BuildCallListValue = { readonly weekMonday: CalendarDate; readonly entries: readonly CallListEntry[] }

/** Les « 10 personnes à appeler cette semaine ». */
export class BuildCallList {
  readonly #users: Pick<UserUsageReadPort, "callCandidates">
  readonly #policy: ReadCockpitPolicy

  constructor({ users, policy }: { users: Pick<UserUsageReadPort, "callCandidates">; policy: ReadCockpitPolicy }) {
    this.#users = users
    this.#policy = policy
  }

  async call({
    actor,
    role,
    today,
  }: {
    actor: Actor | null
    role: UserUsageRole
    today: CalendarDate
  }): Promise<Result<BuildCallListValue>> {
    const allowed = this.#policy.call({ actor })
    if (!allowed.ok) return allowed

    const weekMonday = SchoolWeek.containing(today).monday
    const candidates = await this.#users.callCandidates({ role, today })
    return success({ weekMonday, entries: CallList.draw({ candidates, weekMonday }) })
  }
}
