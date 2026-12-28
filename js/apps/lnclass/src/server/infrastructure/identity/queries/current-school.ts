import { db, sql } from "@lnclass/db"
import type { SqlBool } from "kysely"

/**
 * L'établissement courant de l'enseignant s'il y est encore rattaché, sinon le principal (ADR-0094 §4.2) : l'acteur, la ligne
 * de détail du shell et le profil disent le même établissement.
 */
export async function currentOrPrimarySchool(
  teacherId: number,
  currentSchoolId: number | null,
): Promise<{ id: number; name: string } | null> {
  const row = await db()
    .selectFrom("teacher_schools")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .where("teacher_schools.teacher_id", "=", teacherId)
    .where(sql<SqlBool>`(teacher_schools."primary" OR teacher_schools.school_id = ${currentSchoolId})`)
    .orderBy(sql`teacher_schools.school_id = ${currentSchoolId} DESC NULLS LAST`)
    .limit(1)
    .select(["schools.id", "schools.name"])
    .executeTakeFirst()
  return row ?? null
}

/** L'établissement d'une direction. */
export async function staffSchoolName(userId: number): Promise<string | null> {
  const row = await db()
    .selectFrom("school_staffs")
    .innerJoin("schools", "schools.id", "school_staffs.school_id")
    .where("school_staffs.user_id", "=", userId)
    .limit(1)
    .select("schools.name")
    .executeTakeFirst()
  return row?.name ?? null
}
