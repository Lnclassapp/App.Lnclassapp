import { db, sql } from "@lnclass/db"

export const OfflinePackMark = {
  /**
   * Colonne à lire avec la session (aucune requête de plus) : la première remise si la copie, rattachée à un devoir, est hors ligne
   * ou rendue après elle, sinon NULL.
   */
  SESSION_COLUMN: sql<Date | null>`(SELECT offline_pack_deliveries.first_delivered_at FROM offline_pack_deliveries
    WHERE exercise_sessions.classroom_assignment_id IS NOT NULL
    AND offline_pack_deliveries.student_id = exercise_sessions.student_id
    AND offline_pack_deliveries.exercise_id = exercise_sessions.exercise_id
    AND (exercise_sessions.client_copy_id IS NOT NULL OR exercise_sessions.completed_at >= offline_pack_deliveries.first_delivered_at))`,

  /** → { student_id => première remise } pour les élèves d'une assignation dont une copie rendue sur ce devoir est marquée. */
  async byStudent(assignmentId: number): Promise<Map<number, Date>> {
    const rows = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("offline_pack_deliveries", (join) =>
        join
          .onRef("offline_pack_deliveries.student_id", "=", "exercise_sessions.student_id")
          .onRef("offline_pack_deliveries.exercise_id", "=", "exercise_sessions.exercise_id")
          .on((eb) =>
            eb.or([
              eb("exercise_sessions.client_copy_id", "is not", null),
              eb("exercise_sessions.completed_at", ">=", eb.ref("offline_pack_deliveries.first_delivered_at")),
            ]),
          ),
      )
      .where("exercise_sessions.classroom_assignment_id", "=", assignmentId)
      .where("exercise_sessions.status", "=", "completed")
      .groupBy("exercise_sessions.student_id")
      .select(["exercise_sessions.student_id as studentId"])
      .select(sql<Date>`MIN(offline_pack_deliveries.first_delivered_at)`.as("deliveredAt"))
      .execute()
    return new Map(rows.map((row) => [row.studentId, row.deliveredAt]))
  },
}
