import { db, sql } from "@lnclass/db"

export type LevelsRow = {
  slug: string
  name: string
  position: number
  cycle: string
  seriesNames: string[]
  classroomsCount: number
  coursesCount: number
  generatesClassrooms: boolean
}

/** Niveaux de l'écran de l'équipe, par position : séries, usage (classes, cours), présence au barème des classes. */
export class LevelsQuery {
  call(): Promise<LevelsRow[]> {
    return this.rows(null)
  }

  async find({ slug }: { slug: string }): Promise<LevelsRow | null> {
    return (await this.rows(slug))[0] ?? null
  }

  /** Une requête par table : niveaux, séries liées, classes, cours, barème. */
  private async rows(slug: string | null): Promise<LevelsRow[]> {
    let scope = db().selectFrom("levels").orderBy("position").select(["id", "slug", "name", "position", "cycle"])
    if (slug !== null) scope = scope.where("slug", "=", slug)
    const levels = await scope.execute()
    if (levels.length === 0) return []
    const ids = levels.map(({ id }) => id)
    const series = await this.seriesNames(ids)
    const classrooms = await this.countByLevel("classrooms", ids)
    const courses = await this.countByLevel("courses", ids)
    const planned = await this.plannedLevelIds(ids)
    return levels.map(({ id, ...level }) => ({
      ...level,
      seriesNames: series.get(id) ?? [],
      classroomsCount: classrooms.get(id) ?? 0,
      coursesCount: courses.get(id) ?? 0,
      generatesClassrooms: planned.has(id),
    }))
  }

  private async countByLevel(table: "classrooms" | "courses", levelIds: number[]): Promise<Map<number, number>> {
    const rows = await db()
      .selectFrom(table)
      .where("level_id", "in", levelIds)
      .select((eb) => ["level_id", eb.fn.countAll<number>().as("count")])
      .groupBy("level_id")
      .execute()
    return new Map(rows.map((row) => [row.level_id, row.count]))
  }

  /** Niveaux qui ont au moins un nombre positif au barème (ADR-0058), au premier cycle ou pour un couple encore lié
   * (un couple délié garde son nombre, sans effet). */
  private async plannedLevelIds(levelIds: number[]): Promise<Set<number>> {
    const rows = await db()
      .selectFrom("classroom_plan_entries as entries")
      .where("level_id", "in", levelIds)
      .where("count", ">", 0)
      .where(
        sql<boolean>`(entries.series_id IS NULL OR EXISTS (SELECT 1 FROM level_series
          WHERE level_series.level_id = entries.level_id AND level_series.series_id = entries.series_id))`,
      )
      .select("level_id")
      .distinct()
      .execute()
    return new Set(rows.map((row) => row.level_id))
  }

  private async seriesNames(levelIds: number[]): Promise<Map<number, string[]>> {
    const rows = await db()
      .selectFrom("level_series")
      .innerJoin("series", "series.id", "level_series.series_id")
      .where("level_series.level_id", "in", levelIds)
      .orderBy("series.name")
      .select(["level_series.level_id", "series.name"])
      .execute()
    return new Map([...Map.groupBy(rows, (row) => row.level_id)].map(([id, list]) => [id, list.map(({ name }) => name)]))
  }
}
