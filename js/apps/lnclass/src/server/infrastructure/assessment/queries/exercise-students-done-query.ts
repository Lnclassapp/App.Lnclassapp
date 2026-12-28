import { db, sql } from "@lnclass/db"
import { Medals } from "./medals.ts"

export class ExerciseStudentsDoneQuery {
  /** { exercise public_id => nombre d'élèves } ; un exercice que personne n'a fait est absent. Une seule requête groupée. */
  async call({ exercisePublicIds }: { exercisePublicIds: string[] }): Promise<Map<string, number>> {
    if (exercisePublicIds.length === 0) return new Map()

    const rows = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .where("exercise_sessions.status", "=", "completed")
      .where("exercises.public_id", "in", exercisePublicIds)
      .where(Medals.TREATED_SQL)
      .groupBy("exercises.public_id")
      .select("exercises.public_id as exerciseId")
      .select(sql<number>`COUNT(DISTINCT exercise_sessions.student_id)`.as("students"))
      .execute()
    return new Map(rows.map((row) => [row.exerciseId, row.students]))
  }
}
