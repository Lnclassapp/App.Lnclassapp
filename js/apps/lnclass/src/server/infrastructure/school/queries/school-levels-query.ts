import { db } from "@lnclass/db"
import { currentSchoolYear } from "./sql.ts"

export type SchoolLevelsQueryRow = { slug: string; name: string }

/** Les niveaux ouverts d'un établissement, pour l'inscription. */
export class SchoolLevelsQuery {
  /**
   * Lecture publique, sans use case (ADR-0062) : ni classe, ni effectif, ni enseignant. Établissement inconnu, en brouillon ou
   * désactivé → []. Dans l'ordre du référentiel.
   */
  call({
    schoolPublicId,
    schoolYear = currentSchoolYear(),
  }: {
    schoolPublicId: string | null
    schoolYear?: string
  }): Promise<SchoolLevelsQueryRow[]> {
    const levelIds = db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .where("schools.public_id", "=", schoolPublicId)
      .where("schools.status", "=", "active")
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", schoolYear)
      .select("classrooms.level_id")
    return db().selectFrom("levels").where("id", "in", levelIds).orderBy("position").select(["slug", "name"]).execute()
  }
}
