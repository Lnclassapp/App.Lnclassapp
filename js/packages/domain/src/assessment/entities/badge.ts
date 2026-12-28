import type { BadgeLevel } from "./grading.ts"

/** Le meilleur badge d'un élève pour un exercice. */
export type Badge = {
  readonly studentId: number
  readonly exerciseId: number
  readonly sessionId: number
  readonly level: BadgeLevel
  readonly awardedAt: Date
}
