import { db, sql } from "@lnclass/db"
import type { SqlBool } from "kysely"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { fullName } from "./sql.ts"

/** materials : ses matières dans cet établissement, gardées après le retrait (ADR-0103 §4.1). */
export type DepartedTeachersQueryRow = { publicId: string; name: string; materials: MaterialTag[]; detachedAt: Date }
export type DepartedTeachersQueryOverview = { schoolName: string | null; schoolActive: boolean; teachers: DepartedTeachersQueryRow[] }

// Rattaché de nouveau à CET établissement : il n'est plus à réintégrer. Un autre établissement ne compte pas (ADR-0094).
const NOT_BACK = sql<SqlBool>`NOT EXISTS (SELECT 1 FROM teacher_schools WHERE teacher_schools.teacher_id =
  teacher_school_departures.teacher_id AND teacher_schools.school_id = teacher_school_departures.school_id)`

/** « Enseignants retirés » de la direction : départs ouverts de l'établissement ; rien n'y dit l'autre établissement d'un enseignant. */
export class DepartedTeachersQuery {
  /** schoolId vient toujours du compte de la direction, jamais de l'adresse. Du plus récent au plus ancien. */
  async call({ schoolId }: { schoolId: number }): Promise<DepartedTeachersQueryOverview> {
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select(["name", "status"]).executeTakeFirst()
    const rows = await db()
      .selectFrom("teacher_school_departures")
      .innerJoin("users", "users.id", "teacher_school_departures.teacher_id")
      .where("teacher_school_departures.school_id", "=", schoolId)
      .where("teacher_school_departures.reinstated_at", "is", null)
      .where("users.anonymized_at", "is", null)
      .where(NOT_BACK)
      .orderBy("teacher_school_departures.detached_at", "desc")
      .orderBy("teacher_school_departures.id", "desc")
      .select(["users.public_id as publicId", "teacher_school_departures.detached_at as detachedAt"])
      .select([fullName().as("name"), TeacherMaterialsQuery.column("teacher_school_departures").as("tags")])
      .execute()
    return {
      schoolName: school?.name ?? null,
      schoolActive: school?.status === "active",
      teachers: rows.map(({ publicId, name, tags, detachedAt }) => ({
        publicId,
        name,
        materials: TeacherMaterialsQuery.fromJson(tags),
        detachedAt,
      })),
    }
  }
}
