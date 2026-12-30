import { db, sql } from "@lnclass/db"

export type MaterialsRow = {
  slug: string
  name: string
  shortname: string
  category: string
  coursesCount: number
  teachersCount: number
}

const materials = () =>
  db()
    .selectFrom("materials")
    .select([
      "slug",
      "name",
      "shortname",
      "category",
      sql<number>`(SELECT COUNT(*) FROM courses WHERE courses.material_id = materials.id)`.as("coursesCount"),
      // Les enseignants rattachés qui la portent dans au moins un de leurs établissements, chacun une fois (ADR-0103 §4.5).
      sql<number>`(SELECT COUNT(DISTINCT teacher_school_materials.teacher_id) FROM teacher_school_materials
        JOIN teacher_schools ON teacher_schools.teacher_id = teacher_school_materials.teacher_id
        AND teacher_schools.school_id = teacher_school_materials.school_id
        WHERE teacher_school_materials.material_id = materials.id)`.as("teachersCount"),
    ])

/** Matières de l'écran du référentiel, par nom, avec le nombre de cours et d'enseignants qui les portent. */
export class MaterialsQuery {
  call(): Promise<MaterialsRow[]> {
    return materials().orderBy("name").execute()
  }

  async find({ slug }: { slug: string }): Promise<MaterialsRow | null> {
    return (await materials().where("slug", "=", slug).executeTakeFirst()) ?? null
  }
}
