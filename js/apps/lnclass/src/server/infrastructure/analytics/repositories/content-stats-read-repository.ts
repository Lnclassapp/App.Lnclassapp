import type { ContentStatsReadPort } from "@lnclass/domain/analytics/ports/content-stats-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { ContentStatsQuery } from "../queries/content-stats-query.ts"

type Period = { from: CalendarDate; to: CalendarDate }
type Query = Pick<ContentStatsQuery, keyof ContentStatsReadPort | "labels">

/** Relaie les chiffres des contenus à leur requête. */
export class ContentStatsReadRepository implements ContentStatsReadPort {
  readonly #query: Query

  constructor({ query = new ContentStatsQuery() }: { query?: Query } = {}) {
    this.#query = query
  }

  weakExercises({ from, to, limit }: Period & { limit: number }): ReturnType<ContentStatsReadPort["weakExercises"]> {
    return this.#query.weakExercises({ from, to, limit })
  }

  totals({ from, to }: Period): ReturnType<ContentStatsReadPort["totals"]> {
    return this.#query.totals({ from, to })
  }

  coverage({ from, to }: Period): ReturnType<ContentStatsReadPort["coverage"]> {
    return this.#query.coverage({ from, to })
  }

  /** Hors port : niveaux et matières dans l'ordre du programme, pour nommer les lignes et les colonnes de la couverture. */
  labels(): ReturnType<ContentStatsQuery["labels"]> {
    return this.#query.labels()
  }
}
