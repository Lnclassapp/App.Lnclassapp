import { PublicCourses } from "./public-courses.ts"

export type HomepageMaterial = [slug: string, name: string, category: string]

/** La bande « Matières » de la homepage : les matières qui ont au moins un cours publié, dans l'ordre du programme. Une requête. */
export class HomepageMaterialsQuery {
  async call(): Promise<HomepageMaterial[]> {
    const rows = await PublicCourses.scope()
      .groupBy("materials.id")
      .orderBy(PublicCourses.MATERIAL_ORDER)
      .select(["materials.slug", "materials.name", "materials.category"])
      .execute()
    return rows.map(({ slug, name, category }) => [slug, name, category])
  }
}
