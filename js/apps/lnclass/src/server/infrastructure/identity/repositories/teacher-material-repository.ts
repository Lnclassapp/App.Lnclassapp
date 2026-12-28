import { db, sql } from "@lnclass/db"
import type { TeacherMaterialRepositoryPort } from "@lnclass/domain/identity/ports/teacher-material-repository-port"

type Attachment = { teacherId: number; schoolId: number }

export class TeacherMaterialRepository implements TeacherMaterialRepositoryPort {
  /** L'ordre d'ajout, la matière de l'inscription en tête ; l'id départage un même instant (ADR-0103 §4.1). */
  async materialIdsFor(attachment: Attachment): Promise<number[]> {
    const rows = await listOf(attachment).select("material_id").orderBy("created_at").orderBy("id").execute()
    return rows.map((row) => row.material_id)
  }

  async replace(input: Attachment & { materialIds: readonly number[]; at: Date }): Promise<boolean> {
    const { teacherId, schoolId, materialIds, at } = input
    // Verrou du rattachement : deux enregistrements simultanés se suivent, jamais plus de trois lignes (ADR-0103 §4.4).
    // Plus de rattachement (retiré entre-temps) : rien n'est écrit.
    const locked = await db()
      .selectFrom("teacher_schools")
      .select("id")
      .where("teacher_id", "=", teacherId)
      .where("school_id", "=", schoolId)
      .forUpdate()
      .executeTakeFirst()
    if (!locked) return false

    await db()
      .deleteFrom("teacher_school_materials")
      .where("teacher_id", "=", teacherId)
      .where("school_id", "=", schoolId)
      .where(sql<boolean>`material_id <> ALL(${[...materialIds]}::bigint[])`)
      .execute()
    const kept = await listOf(input).select("material_id").execute()
    const keptIds = new Set(kept.map((row) => row.material_id))
    await insertAll(
      input,
      materialIds.filter((id) => !keptIds.has(id)),
      at,
    )
    return true
  }

  async inherit(input: Attachment & { fromSchoolId: number | null; at: Date }): Promise<boolean> {
    const { teacherId, fromSchoolId, at } = input
    if (await hasList(input)) return true
    const source =
      fromSchoolId !== null && (await hasList({ teacherId, schoolId: fromSchoolId })) ? fromSchoolId : await lastWrittenSchool(teacherId)
    if (source !== null) await insertAll(input, await this.materialIdsFor({ teacherId, schoolId: source }), at)
    return true
  }
}

const listOf = ({ teacherId, schoolId }: Attachment) =>
  db().selectFrom("teacher_school_materials").where("teacher_id", "=", teacherId).where("school_id", "=", schoolId)

const hasList = async (attachment: Attachment): Promise<boolean> =>
  (await listOf(attachment).select("id").limit(1).executeTakeFirst()) !== undefined

const lastWrittenSchool = async (teacherId: number): Promise<number | null> => {
  const row = await db()
    .selectFrom("teacher_school_materials")
    .select("school_id")
    .where("teacher_id", "=", teacherId)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst()
  return row?.school_id ?? null
}

/** Même instant pour toutes : l'id, croissant dans l'ordre d'insertion, les départage. */
const insertAll = async ({ teacherId, schoolId }: Attachment, materialIds: readonly number[], at: Date): Promise<void> => {
  if (materialIds.length === 0) return
  const rows = materialIds.map((id) => ({ teacher_id: teacherId, school_id: schoolId, material_id: id, created_at: at }))
  await db().insertInto("teacher_school_materials").values(rows).execute()
}
