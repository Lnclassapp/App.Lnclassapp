import { db } from "@lnclass/db"
import { ClassroomNumbering } from "@lnclass/domain/classroom/entities/classroom-numbering"
import { compareText } from "@lnclass/domain/school/entities/ruby-text"
import { currentSchoolYear } from "./sql.ts"

type LastClassroom = { publicId: string; name: string }
/** key : « 6eme », « tle-d » ; open : couple offert à l'établissement (« + » possible) ; lastClassroom : celle que « − » retire. */
export type LevelClassroomsQueryRow = {
  key: string
  label: string
  levelSlug: string
  seriesSlug: string | null
  count: number
  lastClassroom: LastClassroom | null
  open: boolean
}
export type LevelClassroomsQueryBlock = { schoolPublicId: string; schoolStatus: string; rows: LevelClassroomsQueryRow[] }

type Level = { id: number; slug: string; name: string; position: number; cycle: string }
type Series = { id: number; slug: string; name: string }
type Pair = { level: Level; series: Series | null; open: boolean }

const keyOf = (levelId: number, seriesId: number | null): string => `${levelId}/${seriesId ?? ""}`

/** Le bloc « Classes par niveau » de la fiche d'un établissement. */
export class LevelClassroomsQuery {
  /**
   * Lignes : couples ouverts au référentiel pour le cycle de l'établissement (un niveau sans série liée en est un), plus ceux qui ont
   * des classes actives de l'année sans être ouverts : la somme des lignes est le total de la fiche.
   */
  async call(input: { publicId: string; schoolYear?: string }): Promise<LevelClassroomsQueryBlock | null> {
    const { publicId, schoolYear = currentSchoolYear() } = input
    const school = await db().selectFrom("schools").where("public_id", "=", publicId).select(["id", "status", "cycle"]).executeTakeFirst()
    if (!school) return null

    const levels = await db().selectFrom("levels").orderBy("position").select(["id", "slug", "name", "position", "cycle"]).execute()
    const series = new Map((await db().selectFrom("series").select(["id", "slug", "name"]).execute()).map((row) => [row.id, row]))
    const classrooms = await db()
      .selectFrom("classrooms")
      .where("school_id", "=", school.id)
      .where("school_year", "=", schoolYear)
      .where("status", "=", "active")
      .select(["level_id", "series_id", "public_id as publicId", "name"])
      .execute()
    const byPair = Map.groupBy(classrooms, (row) => keyOf(row.level_id, row.series_id))

    const levelById = new Map(levels.map((level) => [level.id, level]))
    const pairs = new Map<string, Pair>()
    for (const { level, seriesId } of await openPairs(levels, school.cycle)) {
      pairs.set(keyOf(level.id, seriesId), { level, series: seriesOf(series, seriesId), open: true })
    }
    for (const { level_id, series_id } of classrooms) {
      const level = levelById.get(level_id)
      const key = keyOf(level_id, series_id)
      if (level && !pairs.has(key)) pairs.set(key, { level, series: seriesOf(series, series_id), open: false })
    }
    const sorted = [...pairs].sort(
      ([, a], [, b]) => a.level.position - b.level.position || compareText(a.series?.name ?? "", b.series?.name ?? ""),
    )
    return { schoolPublicId: publicId, schoolStatus: school.status, rows: sorted.map(([key, pair]) => row(pair, byPair.get(key) ?? [])) }
  }
}

const seriesOf = (series: ReadonlyMap<number, Series>, id: number | null): Series | null => (id === null ? null : (series.get(id) ?? null))

/** Comme « Ajouter une classe » : un collège n'a que le premier cycle. */
async function openPairs(levels: Level[], cycle: string): Promise<{ level: Level; seriesId: number | null }[]> {
  const links = await db().selectFrom("level_series").select(["level_id", "series_id"]).execute()
  const linked = Map.groupBy(links, (link) => link.level_id)
  return levels
    .filter((level) => cycle !== "first" || level.cycle === "first")
    .flatMap((level): { level: Level; seriesId: number | null }[] => {
      const own = linked.get(level.id)
      return own ? own.map((link) => ({ level, seriesId: link.series_id })) : [{ level, seriesId: null }]
    })
}

function row({ level, series, open }: Pair, classrooms: LastClassroom[]): LevelClassroomsQueryRow {
  const lastName = ClassroomNumbering.last({ names: classrooms.map(({ name }) => name) })
  const last = classrooms.find(({ name }) => name === lastName)
  return {
    key: series ? `${level.slug}-${series.slug}` : level.slug,
    label: ClassroomNumbering.prefix({ levelName: level.name, seriesName: series?.name ?? null }),
    levelSlug: level.slug,
    seriesSlug: series?.slug ?? null,
    count: classrooms.length,
    lastClassroom: last ? { publicId: last.publicId, name: last.name } : null,
    open,
  }
}
