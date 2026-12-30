import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Door } from "../entities/door.ts"
import type { Feature } from "../entities/feature.ts"
import type { FeatureUsageSegment } from "../entities/feature-usage.ts"
import type { SchoolWeek } from "../entities/school-week.ts"

type Period = { from: CalendarDate; to: CalendarDate }

/** base : actifs du segment, le même pour toutes les fonctionnalités ; activeDays : jours d'usage par utilisateur, ramenés à 30 jours. */
export type FeatureAdoption = { readonly users: number; readonly base: number; readonly activeDays: number | null }

/** L'onglet « Fonctionnalités » du Cockpit ; une mesure sans donnée vaut null, jamais 0 (sauf interest). */
export interface FeatureUsageReadPort {
  adoption(input: Period & { segment: FeatureUsageSegment }): Promise<Readonly<Record<Feature, FeatureAdoption>>>
  /** Part des utilisateurs de la semaine S-4 qui l'utilisent encore la semaine S (0 à 100, une décimale) ; null sans cohorte. */
  retentionS4(input: { segment: FeatureUsageSegment; week: SchoolWeek }): Promise<Readonly<Record<Feature, number | null>>>
  /** Clics sur les portes « Bientôt disponible », tous rôles, comptés par compte ; une porte sans clic vaut 0. */
  interest(input: Period): Promise<Readonly<Record<Door, number>>>
}

export const FeatureUsageReadPort = {
  SEGMENTS: ["students", "teachers"],
} as const satisfies { SEGMENTS: readonly FeatureUsageSegment[] }
