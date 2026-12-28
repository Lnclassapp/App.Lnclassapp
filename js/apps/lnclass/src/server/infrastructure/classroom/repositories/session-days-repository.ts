import { db, transaction } from "@lnclass/db"
import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import type { SessionDaysRepositoryPort } from "@lnclass/domain/classroom/ports/session-days-repository-port"
import pg from "pg"

type Teaching = { teacherId: number; classroomId: number }

// 23001 : PostgreSQL 18 nomme ainsi le refus d'une clé étrangère RESTRICT.
const isForeignKeyViolation = (error: unknown): boolean =>
  error instanceof pg.DatabaseError && (error.code === "23503" || error.code === "23001")

/** Jours de séance d'un enseignant dans une classe, une ligne par jour ; remplacer = supprimer puis insérer. */
export class SessionDaysRepository implements SessionDaysRepositoryPort {
  async for({ teacherId, classroomId }: Teaching): Promise<SessionDays> {
    const rows = await db()
      .selectFrom("classroom_session_days")
      .select("weekday")
      .where("teacher_id", "=", teacherId)
      .where("classroom_id", "=", classroomId)
      .orderBy("weekday")
      .execute()
    return new SessionDays({ weekdays: rows.map((row) => row.weekday) })
  }

  /**
   * Verrouille la déclaration de la classe pour sérialiser les remplacements, même quand la liste est vide.
   * Une déclaration supprimée entre la policy et l'écriture est un refus (B-021).
   */
  async replace({ teacherId, classroomId, weekdays, at }: Teaching & { weekdays: readonly number[]; at: Date }): Promise<boolean> {
    const days = new SessionDays({ weekdays }).weekdays
    try {
      return await transaction(
        async () => {
          const declaration = await db()
            .selectFrom("teacher_classrooms")
            .select("id")
            .where("teacher_id", "=", teacherId)
            .where("classroom_id", "=", classroomId)
            .limit(1)
            .forUpdate()
            .executeTakeFirst()
          if (!declaration) return false

          await db()
            .deleteFrom("classroom_session_days")
            .where("teacher_id", "=", teacherId)
            .where("classroom_id", "=", classroomId)
            .execute()
          if (days.length > 0) {
            await db()
              .insertInto("classroom_session_days")
              .values(days.map((weekday) => ({ teacher_id: teacherId, classroom_id: classroomId, weekday, created_at: at })))
              .onConflict((conflict) => conflict.doNothing())
              .execute()
          }
          return true
        },
        { requiresNew: true },
      )
    } catch (error) {
      if (isForeignKeyViolation(error)) return false
      throw error
    }
  }
}
