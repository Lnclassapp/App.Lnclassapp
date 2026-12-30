import { db, sql } from "@lnclass/db"
import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import type { SqlBool } from "kysely"
import { AudienceFilter } from "./audience-filter.ts"
import { CourseCatalogQuery, clampPage, type PageParam } from "./course-catalog-query.ts"

export type StudentRevisionSheetsRow = { slug: string; name: string; levelName: string; seriesName: string | null; materialName: string }
export type StudentRevisionSheetsPage = { rows: StudentRevisionSheetsRow[]; page: number; pages: number }

/** Les leçons de l'élève qui ont au moins une notion publiée avec une fiche, par pages. */
export class StudentRevisionSheetsQuery {
  async call({ audience, page: asked }: { audience: LevelAudience; page: PageParam }): Promise<StudentRevisionSheetsPage> {
    const scope = db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .where(AudienceFilter.courses(audience))
      .where("courses.status", "=", "published")
      .where("courses.id", "in", (eb) =>
        eb
          .selectFrom("essentials")
          .select("essentials.course_id")
          .where("essentials.status", "=", "published")
          .where(sql<SqlBool>`essentials.sheet <> '{}'::jsonb`),
      )
    const { count } = await scope.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(asked, count, CourseCatalogQuery.PER_PAGE)
    const rows = await scope
      .orderBy(CourseCatalogQuery.PROGRAM_ORDER)
      .offset((page - 1) * CourseCatalogQuery.PER_PAGE)
      .limit(CourseCatalogQuery.PER_PAGE)
      .select(["courses.slug", "courses.name", "levels.name as levelName", "series.name as seriesName", "materials.name as materialName"])
      .execute()
    return { rows, page, pages }
  }
}
