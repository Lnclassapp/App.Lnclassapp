import { db, sql } from "@lnclass/db"

export type ClassroomCourseQueryCourseRow = {
  slug: string
  name: string
  subtitle: string | null
  levelName: string
  seriesName: string | null
  materialName: string
  materialCategory: string
}
/** ADR-0072 §4.1 : le cours ne s'assigne pas ; aucune assignation n'est lue ici. */
export type ClassroomCourseQueryRow = { classroomPublicId: string; classroomName: string; course: ClassroomCourseQueryCourseRow }

/** L'en-tête d'un cours publié vu depuis une classe. */
export class ClassroomCourseQuery {
  /** null : classe inconnue, cours inconnu, non publié ou d'un autre niveau que la classe. */
  async call(input: { classroomPublicId: string; courseSlug: string }): Promise<ClassroomCourseQueryRow | null> {
    const classroom = await db()
      .selectFrom("classrooms")
      .where("public_id", "=", input.classroomPublicId)
      .select(["name", "level_id", "series_id"])
      .executeTakeFirst()
    if (!classroom) return null
    // UDR-0013 : une leçon ne se lit dans une classe que si elle est de son niveau (et de sa série, ou sans série).
    const course = await db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .where("courses.slug", "=", input.courseSlug)
      .where("courses.status", "=", "published")
      .where("courses.level_id", "=", classroom.level_id)
      .where(sql<boolean>`(courses.series_id IS NULL OR courses.series_id = ${classroom.series_id})`)
      .select([
        "courses.slug",
        "courses.name",
        "courses.subtitle",
        "levels.name as levelName",
        "series.name as seriesName",
        "materials.name as materialName",
        "materials.category as materialCategory",
      ])
      .executeTakeFirst()
    return course ? { classroomPublicId: input.classroomPublicId, classroomName: classroom.name, course } : null
  }
}
