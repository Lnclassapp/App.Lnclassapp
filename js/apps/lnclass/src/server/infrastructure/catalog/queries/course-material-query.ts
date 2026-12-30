import { db } from "@lnclass/db"

/** La matière (slug) du cours d'un contenu, que juge ReadOwnMaterialPolicy (audit B-046). */
export class CourseMaterialQuery {
  /** Une seule clé : le slug ou l'id du cours. null : inconnu. */
  async call({ courseSlug = null, courseId = null }: { courseSlug?: string | null; courseId?: number | null }): Promise<string | null> {
    if (courseSlug === null && courseId === null) return null
    const courses = db().selectFrom("courses").innerJoin("materials", "materials.id", "courses.material_id")
    const scope = courseSlug === null ? courses.where("courses.id", "=", courseId) : courses.where("courses.slug", "=", courseSlug)
    const course = await scope.select("materials.slug").executeTakeFirst()
    return course?.slug ?? null
  }
}
