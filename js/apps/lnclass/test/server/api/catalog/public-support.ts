import { db } from "@lnclass/db"
import { type CourseRow, createCourse, fetch, publication, seedReferential } from "../../../catalog/queries/support.ts"

type Given = Omit<NonNullable<Parameters<typeof createCourse>[0]>, "level" | "material">

/** Le référentiel de départ, et de quoi y publier un cours par slug de niveau et de matière. */
export async function publicCatalog() {
  const { levels, series, materials } = await seedReferential()
  return {
    series: (slug: string) => fetch(series, slug),
    course: (level: string, material: string, given: Given = {}): Promise<CourseRow> =>
      createCourse({ level: fetch(levels, level), material: fetch(materials, material), ...given }),
    unpublish: ({ id }: CourseRow, status = "draft") =>
      db().updateTable("courses").set(publication(status)).where("id", "=", id).execute(),
  }
}
