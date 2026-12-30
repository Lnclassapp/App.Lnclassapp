import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { LatencyHistogram } from "../entities/latency-histogram.ts"

/** key : « contrôleur#action ». */
export type ScreenMeasure = { readonly key: string; readonly histogram: LatencyHistogram }

export type OverviewFacts = {
  /** Première heure mesurée de toute la table. */
  readonly firstSampleAt: Date | null
  /** Écrans servis en GET, toutes les clés mesurées. */
  readonly screens: readonly ScreenMeasure[]
  /** Toutes méthodes, fenêtre entière. */
  readonly requests: number
  readonly serverErrors: number
  /** Tâches en échec à traiter maintenant. */
  readonly failedJobs: readonly { readonly className: string; readonly count: number }[]
  /** Statut d'envoi → nombre, depuis le début de la fenêtre. */
  readonly push: Readonly<Record<string, number>>
  /** Dernier jour agrégé. */
  readonly nightlyDay: CalendarDate | null
  /** La dernière exécution du cumul nocturne a-t-elle échoué ? null sans exécution mesurée. */
  readonly nightlyRunFailed: boolean | null
}

/** Mesures de santé technique, sans aucune donnée personnelle (ADR-0155 §4.4). */
export interface OverviewReadPort {
  /** since : début de la fenêtre, une heure pleine. */
  facts(input: { since: Date }): Promise<OverviewFacts>
}
