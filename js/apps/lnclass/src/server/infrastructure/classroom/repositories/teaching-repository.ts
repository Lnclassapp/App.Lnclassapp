import { db, transaction } from "@lnclass/db"
import type { TeachingRepositoryPort } from "@lnclass/domain/classroom/ports/teaching-repository-port"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

/** Déclarations d'enseignement (teacher_classrooms), idempotentes ; les retirer efface d'abord les jours de séance liés. */
export class TeachingRepository implements TeachingRepositoryPort {
  async declare({ teacherId, classroomId, at }: { teacherId: number; classroomId: number; at: Date }): Promise<"created" | "already"> {
    const row = await db()
      .insertInto("teacher_classrooms")
      .values({ teacher_id: teacherId, classroom_id: classroomId, created_at: at })
      .onConflict((conflict) => conflict.columns(["teacher_id", "classroom_id"]).doNothing())
      .returning("id")
      .executeTakeFirst()
    if (!row) return "already"
    requestHqPass("full")
    return "created"
  }

  async withdraw({ teacherId, classroomId }: { teacherId: number; classroomId: number }): Promise<void> {
    await this.#withdraw(teacherId, { classroomId })
  }

  async classroomIdsFor({ teacherId, schoolId = null }: { teacherId: number; schoolId?: number | null }): Promise<number[]> {
    const rows = await db()
      .selectFrom("teacher_classrooms")
      .select("classroom_id")
      .where("teacher_id", "=", teacherId)
      .$if(schoolId !== null, (query) =>
        query.where("classroom_id", "in", db().selectFrom("classrooms").select("id").where("school_id", "=", schoolId)),
      )
      .orderBy("classroom_id")
      .execute()
    return rows.map((row) => row.classroom_id)
  }

  withdrawAllInSchool({ teacherId, schoolId }: { teacherId: number; schoolId: number }): Promise<number> {
    return this.#withdraw(teacherId, { schoolId })
  }

  /**
   * Même ordre de verrouillage que SessionDaysRepository.replace. La clé composite (RESTRICT) des jours de séance
   * refuserait le retrait : ils partent d'abord (ADR-0072 §4.2).
   */
  #withdraw(teacherId: number, scope: { classroomId: number } | { schoolId: number }): Promise<number> {
    return transaction(async () => {
      const locked = await db()
        .selectFrom("teacher_classrooms")
        .select("classroom_id")
        .where("teacher_id", "=", teacherId)
        .where((eb) =>
          "classroomId" in scope
            ? eb("classroom_id", "=", scope.classroomId)
            : eb("classroom_id", "in", eb.selectFrom("classrooms").select("classrooms.id").where("school_id", "=", scope.schoolId)),
        )
        .orderBy("classroom_id")
        .forUpdate("teacher_classrooms")
        .execute()
      const ids = locked.map((row) => row.classroom_id)
      if (ids.length === 0) return 0
      await db().deleteFrom("classroom_session_days").where("teacher_id", "=", teacherId).where("classroom_id", "in", ids).execute()
      const { numDeletedRows } = await db()
        .deleteFrom("teacher_classrooms")
        .where("teacher_id", "=", teacherId)
        .where("classroom_id", "in", ids)
        .executeTakeFirst()
      requestHqPass("full")
      return Number(numDeletedRows)
    })
  }
}
