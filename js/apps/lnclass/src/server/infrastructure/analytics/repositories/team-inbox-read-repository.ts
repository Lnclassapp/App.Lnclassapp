import { InboxItem, type InboxItemKind } from "@lnclass/domain/analytics/entities/inbox-item"
import type { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { TeamInboxReadPort } from "@lnclass/domain/analytics/ports/team-inbox-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { TeamInboxQuery } from "../queries/team-inbox-query.ts"

/** Relaie l'accueil de l'équipe à sa requête, limité aux sortes de lignes permises. */
export class TeamInboxReadRepository implements TeamInboxReadPort {
  readonly #query: Pick<TeamInboxQuery, keyof TeamInboxReadPort>
  readonly #kinds: readonly InboxItemKind[]

  /** kinds : les sortes de ligne que le lecteur a le droit de traiter (la route les déduit des policies) ; toutes par défaut. */
  constructor({
    query = new TeamInboxQuery(),
    kinds = InboxItem.KINDS,
  }: {
    query?: Pick<TeamInboxQuery, keyof TeamInboxReadPort>
    kinds?: readonly InboxItemKind[]
  } = {}) {
    this.#query = query
    this.#kinds = kinds
  }

  pendingItems({ limit }: { limit: number }): Promise<InboxItem[]> {
    return this.#query.pendingItems({ limit, kinds: this.#kinds })
  }

  signupsOn({ date }: { date: CalendarDate }): Promise<number> {
    return this.#query.signupsOn({ date })
  }

  learnersBetween({ from, to }: { from: CalendarDate; to: CalendarDate }): Promise<number | null> {
    return this.#query.learnersBetween({ from, to })
  }

  atRiskSchoolsCount({ week }: { week: SchoolWeek }): Promise<number> {
    return this.#query.atRiskSchoolsCount({ week })
  }
}
