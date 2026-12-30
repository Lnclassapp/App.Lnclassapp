import type { Badge } from "../entities/badge.ts"

export interface BadgeRepositoryPort {
  find(input: { studentId: number; exerciseId: number }): Promise<Badge | null>
  /** Sur (student_id, exercise_id). */
  upsert(input: { badge: Badge }): Promise<Badge>
}
