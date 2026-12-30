import { db, type TeacherSchoolDeparturesTable } from "@lnclass/db"
import { TeacherDeparture } from "@lnclass/domain/school/entities/teacher-departure"
import type { TeacherDepartureRepositoryPort } from "@lnclass/domain/school/ports/teacher-departure-repository-port"
import type { Selectable } from "kysely"

export class TeacherDepartureRepository implements TeacherDepartureRepositoryPort {
  async record(input: { teacherId: number; schoolId: number; detachedById: number; at: Date }): Promise<TeacherDeparture> {
    const { teacherId, schoolId, detachedById, at } = input
    const row = await db()
      .insertInto("teacher_school_departures")
      .values({ teacher_id: teacherId, school_id: schoolId, detached_by_id: detachedById, detached_at: at })
      .returningAll()
      .executeTakeFirstOrThrow()
    return toEntity(row)
  }

  async openFor({ teacherId, schoolId }: { teacherId: number; schoolId: number }): Promise<TeacherDeparture | null> {
    const row = await db()
      .selectFrom("teacher_school_departures")
      .selectAll()
      .where("teacher_id", "=", teacherId)
      .where("school_id", "=", schoolId)
      .where("reinstated_at", "is", null)
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** UPDATE … WHERE reinstated_at IS NULL : une réintégration déjà faite ne se réécrit pas. */
  async close({ id, reinstatedById, at }: { id: number; reinstatedById: number; at: Date }): Promise<void> {
    await db()
      .updateTable("teacher_school_departures")
      .set({ reinstated_by_id: reinstatedById, reinstated_at: at })
      .where("id", "=", id)
      .where("reinstated_at", "is", null)
      .execute()
  }
}

const toEntity = (row: Selectable<TeacherSchoolDeparturesTable>): TeacherDeparture =>
  new TeacherDeparture({
    id: row.id,
    teacherId: row.teacher_id,
    schoolId: row.school_id,
    detachedById: row.detached_by_id,
    detachedAt: row.detached_at,
    reinstatedById: row.reinstated_by_id,
    reinstatedAt: row.reinstated_at,
  })
