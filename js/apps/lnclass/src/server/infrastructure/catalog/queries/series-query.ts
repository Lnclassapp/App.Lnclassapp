import { db } from "@lnclass/db"

export type SeriesRow = { slug: string; name: string; levelNames: string[]; classroomsCount: number; coursesCount: number }
export type SeriesColumn = { id: number; slug: string; name: string }
export type SeriesCell = { levelSlug: string; levelName: string; seriesSlug: string; seriesName: string; linked: boolean; used: boolean }

type Pair = { level_id: number; series_id: number | null }
const key = ({ level_id, series_id }: Pair): string => `${level_id}:${series_id}`

/** La matrice niveau × série. linked : couples liés ; used : couples portés par une classe ou un cours. */
export class SeriesMatrix {
  readonly levels: SeriesColumn[]
  readonly series: SeriesColumn[]
  private readonly linked: ReadonlySet<string>
  private readonly used: ReadonlySet<string>

  constructor({ levels, series, linked, used }: { levels: SeriesColumn[]; series: SeriesColumn[]; linked: Pair[]; used: Pair[] }) {
    this.levels = levels
    this.series = series
    this.linked = new Set(linked.map(key))
    this.used = new Set(used.map(key))
  }

  cell(level: SeriesColumn, series: SeriesColumn): SeriesCell {
    const pair = key({ level_id: level.id, series_id: series.id })
    return {
      levelSlug: level.slug,
      levelName: level.name,
      seriesSlug: series.slug,
      seriesName: series.name,
      linked: this.linked.has(pair),
      used: this.used.has(pair),
    }
  }
}

const levelColumns = () => db().selectFrom("levels").orderBy("position").select(["id", "slug", "name"])
const seriesColumns = () => db().selectFrom("series").orderBy("name").select(["id", "slug", "name"])

/** L'écran des séries : une ligne par série et la matrice niveau × série. */
export class SeriesQuery {
  async call(): Promise<SeriesRow[]> {
    return this.rows(await seriesColumns().execute())
  }

  async find({ slug }: { slug: string }): Promise<SeriesRow | null> {
    return (await this.rows(await seriesColumns().where("slug", "=", slug).execute()))[0] ?? null
  }

  /** Niveaux du second cycle par position en lignes, séries par nom en colonnes : il n'y a pas de série au premier cycle. */
  async matrix(): Promise<SeriesMatrix> {
    return this.buildMatrix(await levelColumns().where("cycle", "=", "second").execute(), await seriesColumns().execute())
  }

  /** null quand le niveau ou la série n'existe pas ; tout cycle, pour nommer un refus. */
  async cell({ levelSlug, seriesSlug }: { levelSlug: string; seriesSlug: string }): Promise<SeriesCell | null> {
    const levels = await levelColumns().where("slug", "=", levelSlug).execute()
    const matrix = await this.buildMatrix(levels, await seriesColumns().where("slug", "=", seriesSlug).execute())
    const [level] = matrix.levels
    const [series] = matrix.series
    return level && series ? matrix.cell(level, series) : null
  }

  private async rows(series: SeriesColumn[]): Promise<SeriesRow[]> {
    if (series.length === 0) return []
    const ids = series.map(({ id }) => id)
    const levels = await db()
      .selectFrom("level_series")
      .innerJoin("levels", "levels.id", "level_series.level_id")
      .where("level_series.series_id", "in", ids)
      .orderBy("levels.position")
      .select(["level_series.series_id", "levels.name"])
      .execute()
    const levelNames = Map.groupBy(levels, (row) => row.series_id)
    const classrooms = await this.countBySeries("classrooms", ids)
    const courses = await this.countBySeries("courses", ids)
    return series.map(({ id, slug, name }) => ({
      slug,
      name,
      levelNames: (levelNames.get(id) ?? []).map((level) => level.name),
      classroomsCount: classrooms.get(id) ?? 0,
      coursesCount: courses.get(id) ?? 0,
    }))
  }

  private async countBySeries(table: "classrooms" | "courses", ids: number[]): Promise<Map<number | null, number>> {
    const rows = await db()
      .selectFrom(table)
      .where("series_id", "in", ids)
      .select((eb) => ["series_id", eb.fn.countAll<number>().as("count")])
      .groupBy("series_id")
      .execute()
    return new Map(rows.map((row) => [row.series_id, row.count]))
  }

  private async buildMatrix(levels: SeriesColumn[], series: SeriesColumn[]): Promise<SeriesMatrix> {
    const levelIds = levels.map(({ id }) => id)
    const seriesIds = series.map(({ id }) => id)
    if (levelIds.length === 0 || seriesIds.length === 0) return new SeriesMatrix({ levels, series, linked: [], used: [] })
    const pairs = (table: "classrooms" | "courses" | "level_series"): Promise<Pair[]> =>
      db()
        .selectFrom(table)
        .where("level_id", "in", levelIds)
        .where("series_id", "in", seriesIds)
        .select(["level_id", "series_id"])
        .distinct()
        .execute()
    const used = [...(await pairs("classrooms")), ...(await pairs("courses"))]
    return new SeriesMatrix({ levels, series, linked: await pairs("level_series"), used })
  }
}
