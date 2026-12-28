import { db } from "@lnclass/db"

/** current : l'établissement courant de la session. Aucun identifiant de la base (ADR-0029). */
export type TeacherSchoolsQueryRow = {
  publicId: string
  name: string
  sigle: string | null
  drenaName: string
  primary: boolean
  current: boolean
}

/** Les établissements de l'enseignant connecté, le principal d'abord. */
export class TeacherSchoolsQuery {
  /** teacherId, currentSchoolId : du compte connecté, jamais un paramètre. Une requête. */
  async call({ teacherId, currentSchoolId }: { teacherId: number; currentSchoolId: number | null }): Promise<TeacherSchoolsQueryRow[]> {
    const rows = await db()
      .selectFrom("teacher_schools")
      .innerJoin("schools", "schools.id", "teacher_schools.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("teacher_schools.teacher_id", "=", teacherId)
      .orderBy("teacher_schools.primary", "desc")
      .orderBy("teacher_schools.created_at")
      .orderBy("teacher_schools.id")
      .select(["schools.id", "schools.public_id as publicId", "schools.name", "schools.sigle", "drenas.name as drenaName"])
      .select("teacher_schools.primary")
      .execute()
    return rows.map(({ id, ...row }) => ({ ...row, current: id === currentSchoolId }))
  }
}
