import { db, sql } from "@lnclass/db"
import { type BadgeLevel, Grading, type Mastery } from "@lnclass/domain/assessment/entities/grading"
import { Medals } from "./medals.ts"

/**
 * bestScorePercent : la meilleure des copies qui gagnent une médaille, null sans elle : « À refaire » n'a pas de note (UDR-0207) ;
 * resumeNumber : rang de la question où reprendre la session en cours (UDR-0087 §3.1), null sans elle.
 */
export type ExerciseProgressRow = {
  badgeLevel: BadgeLevel | null
  bestScorePercent: number | null
  mastery: Mastery | null
  completedCount: number
  startedSessionPublicId: string | null
  resumeNumber: number | null
}

export class ExerciseProgressQuery {
  async call(input: { studentId: number; exerciseId: number }): Promise<ExerciseProgressRow> {
    const sessions = db()
      .selectFrom("exercise_sessions")
      .where("student_id", "=", input.studentId)
      .where("exercise_id", "=", input.exerciseId)
    const { best, completedCount } = await sessions
      .where("status", "=", "completed")
      .select(sql<number | null>`MAX(score_percent) FILTER (WHERE ${Medals.EARNED_SQL})`.as("best"))
      .select((eb) => eb.fn.countAll<number>().as("completedCount"))
      .executeTakeFirstOrThrow()
    const badge = await db()
      .selectFrom("exercise_badges")
      .where("student_id", "=", input.studentId)
      .where("exercise_id", "=", input.exerciseId)
      .select("level")
      .$narrowType<{ level: BadgeLevel }>()
      .executeTakeFirst()
    const started = await sessions.where("status", "=", "started").select(["public_id", "answered_count"]).executeTakeFirst()
    return {
      badgeLevel: badge?.level ?? null,
      bestScorePercent: best,
      mastery: best === null ? null : Grading.masteryFor(best),
      completedCount,
      startedSessionPublicId: started?.public_id ?? null,
      resumeNumber: started ? started.answered_count + 1 : null,
    }
  }
}
