import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { Membership } from "@lnclass/domain/classroom/entities/membership"
import type { StudentArrivalChannel } from "@lnclass/domain/classroom/entities/student-arrival-channel"
import type { MembershipRepositoryPort } from "@lnclass/domain/classroom/ports/membership-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

type Pair = { classroomId: number; studentId: number }

/** Adhésions des élèves : une seule classe principale active (index partiel), voie d'arrivée, retrait. */
export class MembershipRepository implements MembershipRepositoryPort {
  async primaryFor({ studentId }: { studentId: number }): Promise<Membership | null> {
    const row = await db()
      .selectFrom("classroom_students as member")
      .innerJoin("classrooms", "classrooms.id", "member.classroom_id")
      .select(["member.classroom_id", "member.student_id", "member.primary", "member.joined_at", "member.left_at"])
      .select(["classrooms.status", "member.joined_via", "member.removed_at"])
      .where("member.student_id", "=", studentId)
      .where("member.primary", "=", true)
      .where("member.left_at", "is", null)
      .limit(1)
      .executeTakeFirst()
    if (!row) return null
    return new Membership({
      classroomId: row.classroom_id,
      studentId: row.student_id,
      primary: row.primary,
      joinedAt: row.joined_at,
      leftAt: row.left_at,
      classroomStatus: row.status,
      joinedVia: row.joined_via,
      removedAt: row.removed_at,
    })
  }

  /** Une ligne par élève et par classe (index unique) : celle d'un élève parti est rouverte, jamais doublée. */
  async addPrimary({ classroomId, studentId, via, at }: Pair & { via: StudentArrivalChannel; at: Date }): Promise<Result> {
    const opened = { primary: true, joined_at: at, joined_via: via }
    try {
      // Point de sauvegarde : un index unique qui refuse ne casse pas la transaction du use case.
      await transaction(
        async () => {
          const reopened = await db()
            .updateTable("classroom_students")
            .set({ ...opened, left_at: null, removed_at: null, removed_by_id: null })
            .where("classroom_id", "=", classroomId)
            .where("student_id", "=", studentId)
            .where("left_at", "is not", null)
            .executeTakeFirst()
          if (reopened.numUpdatedRows > 0n) return
          await db()
            .insertInto("classroom_students")
            .values({ classroom_id: classroomId, student_id: studentId, ...opened })
            .execute()
        },
        { requiresNew: true },
      )
      requestHqPass("full")
      return success()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { base: ["already_member"] })
    }
  }

  async leavePrimary({ studentId, at }: { studentId: number; at: Date }): Promise<boolean> {
    const { numUpdatedRows } = await db()
      .updateTable("classroom_students")
      .set({ left_at: at })
      .where("student_id", "=", studentId)
      .where("primary", "=", true)
      .where("left_at", "is", null)
      .executeTakeFirst()
    if (numUpdatedRows > 0n) requestHqPass("full")
    return numUpdatedRows > 0n
  }

  async remove({ classroomId, studentId, removedById, at }: Pair & { removedById: number; at: Date }): Promise<boolean> {
    const { numUpdatedRows } = await db()
      .updateTable("classroom_students")
      .set({ left_at: at, removed_at: at, removed_by_id: removedById })
      .where("classroom_id", "=", classroomId)
      .where("student_id", "=", studentId)
      .where("left_at", "is", null)
      .executeTakeFirst()
    if (numUpdatedRows > 0n) requestHqPass("full")
    return numUpdatedRows > 0n
  }

  async isRemovedFrom({ classroomId, studentId }: Pair): Promise<boolean> {
    const row = await db()
      .selectFrom("classroom_students")
      .select("id")
      .where("classroom_id", "=", classroomId)
      .where("student_id", "=", studentId)
      .where("removed_at", "is not", null)
      .limit(1)
      .executeTakeFirst()
    return row !== undefined
  }

  async leaveAll({ studentId, at }: { studentId: number; at: Date }): Promise<void> {
    const { numUpdatedRows } = await db()
      .updateTable("classroom_students")
      .set({ left_at: at })
      .where("student_id", "=", studentId)
      .where("left_at", "is", null)
      .executeTakeFirst()
    if (numUpdatedRows > 0n) requestHqPass("full")
  }
}
