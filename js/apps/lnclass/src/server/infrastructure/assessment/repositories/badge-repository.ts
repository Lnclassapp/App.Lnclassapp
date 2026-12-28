import { db, sql } from "@lnclass/db"
import type { Badge } from "@lnclass/domain/assessment/entities/badge"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import type { BadgeRepositoryPort } from "@lnclass/domain/assessment/ports/badge-repository-port"

export class BadgeRepository implements BadgeRepositoryPort {
  async find({ studentId, exerciseId }: { studentId: number; exerciseId: number }): Promise<Badge | null> {
    const row = await db()
      .selectFrom("exercise_badges")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("exercise_id", "=", exerciseId)
      .limit(1)
      .executeTakeFirst()
    if (!row) return null
    return {
      studentId: row.student_id,
      exerciseId: row.exercise_id,
      sessionId: row.exercise_session_id,
      level: row.level as BadgeLevel,
      awardedAt: row.awarded_at,
    }
  }

  /** Le domaine ne remplace un badge que par un palier supérieur (Grading.isUpgrade). */
  async upsert({ badge }: { badge: Badge }): Promise<Badge> {
    const now = sql<Date>`CURRENT_TIMESTAMP`
    await db()
      .insertInto("exercise_badges")
      .values({
        student_id: badge.studentId,
        exercise_id: badge.exerciseId,
        exercise_session_id: badge.sessionId,
        level: badge.level,
        awarded_at: badge.awardedAt,
        created_at: now,
        updated_at: now,
      })
      .onConflict((conflict) =>
        conflict.columns(["student_id", "exercise_id"]).doUpdateSet((eb) => ({
          exercise_session_id: eb.ref("excluded.exercise_session_id"),
          level: eb.ref("excluded.level"),
          awarded_at: eb.ref("excluded.awarded_at"),
          // Comme l'upsert de Rails : une ligne inchangée garde son updated_at.
          updated_at: sql<Date>`CASE WHEN (exercise_badges.exercise_session_id, exercise_badges.level, exercise_badges.awarded_at)
            IS NOT DISTINCT FROM (excluded.exercise_session_id, excluded.level, excluded.awarded_at)
            THEN exercise_badges.updated_at ELSE CURRENT_TIMESTAMP END`,
        })),
      )
      .execute()
    return badge
  }
}
