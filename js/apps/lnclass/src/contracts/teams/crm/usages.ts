/** GET /teams/schools/:school_public_id/usage */
export type UsageModel = {
  accountsCount: number
  /** Sur 14 jours. */
  activeStudentsCount: number
  /** 0 : aujourd'hui ; null : jamais. */
  daysSinceActivity: number | null
}
