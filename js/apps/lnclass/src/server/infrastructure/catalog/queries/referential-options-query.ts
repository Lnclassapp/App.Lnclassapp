import { db } from "@lnclass/db"

export type LevelOptionRow = { id: number; slug: string; name: string; cycle: string }
export type SeriesOptionRow = { id: number; slug: string; name: string }
export type MaterialOptionRow = { id: number; slug: string; name: string; shortname: string; category: string }
/** seriesByLevel : par id de niveau, triées par nom ; un niveau sans série n'y figure pas. */
export type ReferentialOptionsRow = {
  levels: LevelOptionRow[]
  seriesByLevel: Map<number, SeriesOptionRow[]>
  materials: MaterialOptionRow[]
}

/** Options des formulaires : niveaux par position, séries permises de chaque niveau, matières avec leur catégorie. */
export class ReferentialOptionsQuery {
  async call(): Promise<ReferentialOptionsRow> {
    return {
      levels: await db().selectFrom("levels").orderBy("position").select(["id", "slug", "name", "cycle"]).execute(),
      seriesByLevel: await this.seriesByLevel(),
      materials: await db().selectFrom("materials").orderBy("name").select(["id", "slug", "name", "shortname", "category"]).execute(),
    }
  }

  private async seriesByLevel(): Promise<Map<number, SeriesOptionRow[]>> {
    const rows = await db()
      .selectFrom("level_series")
      .innerJoin("series", "series.id", "level_series.series_id")
      .orderBy("series.name")
      .select(["level_series.level_id", "series.id", "series.slug", "series.name"])
      .execute()
    const byLevel = Map.groupBy(rows, (row) => row.level_id)
    return new Map([...byLevel].map(([levelId, list]) => [levelId, list.map(({ id, slug, name }) => ({ id, slug, name }))]))
  }
}
