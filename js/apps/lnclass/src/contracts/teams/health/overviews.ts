import type { NightlyStatus, OverviewItem, OverviewScreen } from "@lnclass/domain/health/entities/overview"

/** Les chiffres de la santé technique ; une mesure absente vaut null, jamais 0. */
export type HealthModel = {
  firstSampleAt: string | null
  isMeasured: boolean
  withinBudgetPercent: number | null
  withinBudgetCount: number
  countedScreens: number
  serverErrorPercent: number | null
  serverErrors: number
  failedJobsTotal: number
  pushDeliveredPercent: number | null
  pushFailed: number
  pushAttempted: number
  nightlyStatus: NightlyStatus
  nightlyLateDays: number | null
  slowest: Pick<OverviewScreen, "key" | "requests" | "p95" | "shareUnderBudget" | "isWithinBudget">[]
  toTreat: readonly OverviewItem[]
}
export type HealthOverviewModel = { askedWeek: string | null } & ({ failed: true } | ({ failed: false } & HealthModel))
