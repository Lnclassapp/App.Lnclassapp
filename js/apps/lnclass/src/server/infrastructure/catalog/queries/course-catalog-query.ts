import { db, sql } from "@lnclass/db"
import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { SqlBool } from "kysely"
import { TextSearch } from "../../shared/text-search.ts"
import { AudienceFilter } from "./audience-filter.ts"

export type CourseProgress = "new" | "started" | "done"
/** review : une lacune en attente de cet élève sur la fiche (« À revoir ») ; toujours faux pour l'enseignant. */
export type CourseCatalogEssentialRow = { slug: string; name: string; review: boolean }
export type CourseCatalogMaterialRow = { slug: string; name: string }
/** resumeEssentialSlug : la fiche de « Reprendre ». essentials : pour l'enseignant, et pour l'élève avec withEssentials ; [] sinon. */
export type CourseCatalogRow = {
  slug: string
  name: string
  subtitle: string | null
  levelName: string
  seriesName: string | null
  materialName: string
  materialCategory: string
  status: string
  materialSlug: string
  materialPosition: number | null
  progress: CourseProgress
  resumeEssentialSlug: string | null
  essentials: CourseCatalogEssentialRow[]
}
/** materialCounts : { slug de matière => cours } sur toute la recherche, pas seulement la page ; {} sans groupes. */
export type CourseCatalogPage = {
  rows: CourseCatalogRow[]
  totalCount: number
  page: number
  pages: number
  materialCounts: Record<string, number>
}
export type CourseCatalogFilters = {
  level?: string | null
  series?: string | null
  material?: string | null
  search?: string | null
  audience?: LevelAudience | null
  materialIds?: readonly number[] | null
}
/** Un numéro de page venu de l'adresse ; tout ce qui n'est pas un nombre vaut 1. */
export type PageParam = string | number | readonly string[] | null

type Progress = Pick<CourseCatalogRow, "progress" | "resumeEssentialSlug">
type Read = { slug: string; status: string; last_read_at: Date | null }

const NEUTRAL: Progress = { progress: "new", resumeEssentialSlug: null }
// Une matière sans rang vient après, par nom (ADR-0090 §4.2).
const MATERIAL_ORDER = sql`materials.position ASC NULLS LAST, materials.name`
// Leçon 2 avant Leçon 10 ; un cours sans numéro de leçon vient après, par nom.
const LESSON_NUMBER = sql`(substring(courses.subtitle from '(?i)leçon\\s+(\\d+)'))::integer ASC NULLS LAST`
const PROGRAM_ORDER = sql`${MATERIAL_ORDER}, ${LESSON_NUMBER}, courses.name, courses.id`
const CATALOG_ORDER = sql`materials.name, levels.position, ${LESSON_NUMBER}, courses.name, courses.id`

const present = (value: string | null): value is string => value !== null && value.trim() !== ""

/** Les pages d'une liste, et la page demandée ramenée à la plus proche (String#to_i de Ruby : « 2abc » vaut 2, « page[]=2 » vaut 0, donc 1). */
export function clampPage(page: PageParam, totalCount: number, perPage: number): { page: number; pages: number } {
  const pages = Math.max(Math.ceil(totalCount / perPage), 1)
  const digits = typeof page === "object" ? undefined : /^\s*([+-]?\d+(?:_\d+)*)/.exec(String(page))?.[1]
  return { page: Math.min(Math.max(Number(digits?.replaceAll("_", "") ?? 0), 1), pages), pages }
}

/** Le catalogue (CA-01) par pages : l'équipe lit tout, les autres le publié ; l'élève reçoit son avancement, l'enseignant les fiches de chaque leçon. */
export class CourseCatalogQuery {
  /** 24 tient en lignes pleines sur 1, 2 ou 3 colonnes. */
  static readonly PER_PAGE = 24
  /** L'enseignant lit toutes les leçons de sa matière d'un coup : un titre de niveau ne se coupe pas entre deux pages. */
  static readonly TEACHER_PER_PAGE = 200
  static readonly MATERIAL_ORDER = MATERIAL_ORDER
  static readonly LESSON_NUMBER = LESSON_NUMBER
  static readonly PROGRAM_ORDER = PROGRAM_ORDER

  /**
   * level, series, material : slugs ; vides, ils sont ignorés. La série ne s'applique qu'avec un niveau.
   * materialIds : les matières de l'enseignant ; groupByMaterial : l'enseignant de plusieurs matières, rangé comme l'élève.
   * Deux requêtes (le compte, la page), une de plus pour l'avancement et une de plus pour les fiches.
   */
  async call(
    input: { actor: Actor; page?: PageParam; groupByMaterial?: boolean; withEssentials?: boolean; perPage?: number } & CourseCatalogFilters,
  ): Promise<CourseCatalogPage> {
    const { actor, groupByMaterial = false, perPage = CourseCatalogQuery.PER_PAGE } = input
    const scope = this.filtered(input)
    const studentId = actor.isStudent ? actor.userId : null
    const grouped = studentId !== null || groupByMaterial
    const materialCounts = grouped ? await this.countByMaterial(scope) : {}
    const totalCount = grouped ? Object.values(materialCounts).reduce((sum, count) => sum + count, 0) : await this.count(scope)
    const { page, pages } = clampPage(input.page ?? 1, totalCount, perPage)
    const rows = await scope
      .select([
        "courses.id",
        "courses.slug",
        "courses.name",
        "courses.subtitle",
        "levels.name as levelName",
        "series.name as seriesName",
        "materials.name as materialName",
        "materials.category as materialCategory",
        "courses.status",
        "materials.slug as materialSlug",
        "materials.position as materialPosition",
      ])
      .orderBy(grouped ? PROGRAM_ORDER : CATALOG_ORDER)
      .offset((page - 1) * perPage)
      .limit(perPage)
      .execute()
    const ids = rows.map((row) => row.id)
    const progress = studentId === null ? new Map<number, Progress>() : await this.progressByCourse(studentId, ids)
    const essentials = input.withEssentials || actor.isTeacher ? await this.essentialsByCourse(ids, studentId) : new Map()
    return {
      rows: rows.map(({ id, ...row }) => ({ ...row, ...(progress.get(id) ?? NEUTRAL), essentials: essentials.get(id) ?? [] })),
      totalCount,
      page,
      pages,
      materialCounts,
    }
  }

  /** Les matières d'une audience d'élève (une leçon publiée de son niveau), dans l'ordre du programme. */
  async studentMaterials({ audience }: { audience: LevelAudience }): Promise<CourseCatalogMaterialRow[]> {
    const rows = await db()
      .selectFrom("courses")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .where(AudienceFilter.courses(audience))
      .where("courses.status", "=", "published")
      .select(["materials.slug", "materials.name", "materials.position"])
      .distinct()
      .orderBy(MATERIAL_ORDER)
      .execute()
    return rows.map(({ slug, name }) => ({ slug, name }))
  }

  private filtered({
    actor,
    level = null,
    series = null,
    material = null,
    search = null,
    audience = null,
    materialIds = null,
  }: { actor: Actor } & CourseCatalogFilters) {
    let scope = db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .leftJoin("series", "series.id", "courses.series_id")
    if (!actor.isTeam) scope = scope.where("courses.status", "=", "published")
    if (audience) scope = scope.where(AudienceFilter.courses(audience))
    if (materialIds) scope = scope.where(sql<SqlBool>`courses.material_id = ANY(${materialIds})`)
    if (present(level)) {
      scope = scope.where("levels.slug", "=", level)
      // La règle d'AudienceFilter, par slug : le cours sans série n'est gardé que si la série existe, pour qu'une série inconnue ne donne rien.
      if (present(series)) {
        scope = scope.where(
          sql<SqlBool>`(series.slug = ${series} OR (courses.series_id IS NULL AND EXISTS (SELECT 1 FROM series known WHERE known.slug = ${series})))`,
        )
      }
    }
    if (present(material)) scope = scope.where("materials.slug", "=", material)
    return TextSearch.apply(scope, search, { columns: ["courses.name"] })
  }

  private async count(scope: ReturnType<CourseCatalogQuery["filtered"]>): Promise<number> {
    const { count } = await scope.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    return count
  }

  private async countByMaterial(scope: ReturnType<CourseCatalogQuery["filtered"]>): Promise<Record<string, number>> {
    const rows = await scope
      .select((eb) => ["materials.slug", eb.fn.countAll<number>().as("count")])
      .groupBy("materials.slug")
      .execute()
    return Object.fromEntries(rows.map(({ slug, count }) => [slug, count]))
  }

  /** Les fiches publiées des cours de la page, lues ou non, et les fiches lues qui ne le sont plus (la dernière ouverte a pu être dépubliée). */
  private async progressByCourse(studentId: number, courseIds: number[]): Promise<Map<number, Progress>> {
    if (courseIds.length === 0) return new Map()
    const rows = await db()
      .selectFrom("essentials")
      .leftJoin("essential_reads", (join) =>
        join.onRef("essential_reads.essential_id", "=", "essentials.id").on("essential_reads.student_id", "=", studentId),
      )
      .where("essentials.course_id", "in", courseIds)
      .where((eb) => eb.or([eb("essentials.status", "=", "published"), eb("essential_reads.id", "is not", null)]))
      .orderBy("essentials.position")
      .orderBy("essentials.id")
      .select(["essentials.course_id", "essentials.slug", "essentials.status", "essential_reads.last_read_at"])
      .execute()
    return new Map([...Map.groupBy(rows, (row) => row.course_id)].map(([id, essentials]) => [id, progressOf(essentials)]))
  }

  /** Les fiches publiées des leçons de la page ; « à revoir » se lit dans la même requête, jamais sur les lacunes d'un autre élève. */
  private async essentialsByCourse(courseIds: number[], studentId: number | null): Promise<Map<number, CourseCatalogEssentialRow[]>> {
    if (courseIds.length === 0) return new Map()
    const review =
      studentId === null
        ? sql<boolean>`FALSE`
        : sql<boolean>`EXISTS (SELECT 1 FROM knowledge_gaps WHERE knowledge_gaps.essential_id = essentials.id
            AND knowledge_gaps.student_id = ${studentId} AND knowledge_gaps.status = 'pending')`
    const rows = await db()
      .selectFrom("essentials")
      .where("course_id", "in", courseIds)
      .where("status", "=", "published")
      .orderBy("position")
      .orderBy("id")
      .select(["course_id", "slug", "name", review.as("review")])
      .execute()
    const byCourse = Map.groupBy(rows, (row) => row.course_id)
    return new Map([...byCourse].map(([id, list]) => [id, list.map(({ slug, name, review }) => ({ slug, name, review }))]))
  }
}

/** « new » sans fiche publiée lue ; « done » quand toutes le sont ; sinon « started », avec la dernière fiche ouverte si elle est encore
 * publiée, à défaut la première fiche publiée non lue (CA-10). essentials : par position. */
function progressOf(essentials: Read[]): Progress {
  const published = essentials.filter(({ status }) => status === "published")
  const unread = published.filter(({ last_read_at }) => last_read_at === null)
  if (unread.length === published.length) return NEUTRAL
  const [firstUnread] = unread
  if (!firstUnread) return { progress: "done", resumeEssentialSlug: null }
  const last = essentials.reduce((latest, read) => (Number(read.last_read_at) > Number(latest.last_read_at) ? read : latest))
  return { progress: "started", resumeEssentialSlug: last.status === "published" ? last.slug : firstUnread.slug }
}
