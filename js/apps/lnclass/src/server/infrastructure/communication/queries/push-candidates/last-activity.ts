import { db, sql } from "@lnclass/db"

/** La dernière activité de chaque élève (définition de l'entonnoir, ADR-0126) ; lue par les motifs « inactif » et « résultat ». */
export class LastActivity {
  /**
   * La plus récente de : lecture d'une notion, session commencée ou terminée, réponse à une question. Absents : un élève sans
   * activité, un compte anonymisé ou qui n'est pas un élève.
   */
  async at({ userIds }: { userIds: readonly number[] }): Promise<Map<number, Date>> {
    if (userIds.length === 0) return new Map()
    const { rows } = await sql<{ userId: number; lastActiveAt: Date | null }>`
      SELECT u.id AS "userId",
             GREATEST(
               (SELECT MAX(r.last_read_at) FROM essential_reads r WHERE r.student_id = u.id),
               (SELECT MAX(GREATEST(e.started_at, e.completed_at)) FROM exercise_sessions e WHERE e.student_id = u.id),
               (SELECT MAX(a.answered_at) FROM question_attempts a JOIN exercise_sessions e ON e.id = a.exercise_session_id
                 WHERE e.student_id = u.id)
             ) AS "lastActiveAt"
        FROM users u
       WHERE u.id = ANY(${userIds}::bigint[]) AND u.role = 'student' AND u.anonymized_at IS NULL`.execute(db())
    return new Map(rows.flatMap(({ userId, lastActiveAt }) => (lastActiveAt ? [[userId, lastActiveAt] as const] : [])))
  }
}
