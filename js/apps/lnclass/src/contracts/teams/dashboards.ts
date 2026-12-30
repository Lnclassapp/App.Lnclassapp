import type { LeverUnit } from "@lnclass/domain/analytics/entities/lever-movement"
import type { CockpitFrameModel } from "./cockpit/base.ts"

export const LEVERS = ["activated", "retention", "teachers", "classes"] as const
export type LeverKey = (typeof LEVERS)[number]
export type LeverModel = { value: number | null; previous: number | null }

export type CockpitSummaryModel = {
  /** null, jamais 0, pour une semaine sans exercice terminé. */
  learners: number | null
  previousLearners: number | null
  /** Une valeur par semaine du cadre, dans le même ordre. */
  series: (number | null)[]
  /** null avant 4 semaines mesurées ; missing : ce qu'il manque aux élèves de la semaine. */
  goal: { target: number; missing: number } | null
  growth: number | null
  levers: Record<LeverKey, LeverModel> & { activated: { share: number | null } }
  movements: { key: LeverKey; direction: "up" | "down"; unit: LeverUnit; change: number; points: number | null }[]
  sources: { source: string; count: number }[]
  cardsActivated: number
}

/** failed : la lecture a échoué (500) ; l'en-tête, les onglets et le sélecteur restent. */
export type DashboardModel = CockpitFrameModel & ({ failed: true } | { failed: false; summary: CockpitSummaryModel })
