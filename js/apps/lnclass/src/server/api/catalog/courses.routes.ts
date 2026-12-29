import { RecordEssentialRead } from "@lnclass/domain/assessment/use-cases/record-essential-read"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import type {
  CourseModel,
  CourseSheetModel,
  CoursesModel,
  GroupedLessonsPage,
  LessonCardRow,
  LessonCardsPage,
  LessonFilters,
  LessonsPage,
  NamedOption,
  StaffLessonRow,
  StudentLessonRow,
  TeacherLessonRow,
} from "#contracts/catalog/courses.ts"
import { queryParam } from "#server/http/body.ts"
import { isPrefetch } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { RemediationProposalsQuery } from "#server/infrastructure/assessment/queries/remediation-proposals-query.ts"
import { EssentialReadRepository, isOutage } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import {
  type CourseCatalogPage,
  CourseCatalogQuery,
  type CourseCatalogRow,
} from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { CourseDetailQuery, type CourseDetailRow } from "#server/infrastructure/catalog/queries/course-detail-query.ts"
import { PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { ReferentialOptionsQuery, type ReferentialOptionsRow } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { RevisionSheetQuery } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { refuseOutOfLevel, refuseOutOfMaterial, studentAudience, teacherScope } from "./reads-own-level.ts"
import { revisionModel } from "./revision-model.ts"
import { prepareModel } from "./sheet-models.ts"

/** La matière des dernières leçons lues par l'élève sur ordinateur, gardée en session (même clé que Rails). */
const LESSON_MATERIAL_KEY = "courses_lesson_material"

export default (router: Router): void => {
  router.get("/api/courses", signedIn(), async (c) => {
    const { actor } = c.var
    const request: ListRequest = { actor, filters: filtersOf(c), page: queryParam(c, "page") ?? null, frame: frameOf(c) }
    if (actor.isStudent) return studentCourses(c, request)
    return c.json(await (actor.isTeacher ? teacherCourses(request) : staffCourses(request)))
  })

  router.get("/api/courses/:slug", signedIn(), (c) =>
    readCourse(c, c.req.param("slug"), async (detail) => {
      const { actor } = c.var
      const { slug, name, subtitle, levelName, seriesName, materialName, materialSlug, materialCategory, status } = detail.course
      const revision = await new RevisionSheetQuery().call({ courseSlug: slug, actor })
      const prepare = await new PrepareSheetsQuery().call({ courseSlug: slug, actor })
      const hasRevision = revision.kind === "sheet"
      const heading = { name, subtitle, levelName, seriesName, materialName }
      if (actor.isStudent) {
        await recordReads(c, actor, detail)
        return {
          view: "student",
          course: { slug, ...heading, materialSlug },
          hasRevision,
          prepare: prepareModel(prepare, { student: true }),
        }
      }
      if (actor.isTeacher) {
        const lesson = { course: heading, classroomName: null, hasRevision, gaps: null, prepare: prepareModel(prepare) }
        return { view: "teacher", courseSlug: slug, materialSlug, lesson }
      }
      return {
        view: "staff",
        course: { slug, ...heading, materialCategory },
        status: new ManageContentPolicy().call({ actor }).ok ? status : null,
        revision: revisionModel(revision, { isTeam: actor.isTeam }),
        prepare: prepareModel(prepare),
      } satisfies CourseModel
    }),
  )

  // CA-12 : la fiche de l'élève et de l'enseignant a sa page ; les autres la lisent sur la page de la leçon.
  router.get("/api/courses/:course_slug/fiche", signedIn(), (c) =>
    readCourse(c, c.req.param("course_slug"), async ({ course: { slug, name }, essentials }) => {
      const { actor } = c.var
      if (!actor.isStudent && !actor.isTeacher) return redirectTo(c, `/courses/${slug}#fiche-de-revision`)
      const revision = await new RevisionSheetQuery().call({ courseSlug: slug, actor })
      const proposals = actor.isStudent
        ? await new RemediationProposalsQuery().call({ studentId: actor.userId, essentialSlugs: essentials.map((notion) => notion.slug) })
        : null
      const backHref = (actor.isStudent && revisionSheetsHref(c)) || `/courses/${slug}`
      return { name, backHref, revision: revisionModel(revision, { proposals }) } satisfies CourseSheetModel
    }),
  )
}

type Frame = "courses" | "lessons" | null
type ListRequest = { actor: Actor; filters: LessonFilters; page: string | null; frame: Frame }

function filtersOf(c: AppContext): LessonFilters {
  const filters: LessonFilters = {}
  for (const name of ["level", "series", "material", "q"] as const) {
    const value = queryParam(c, name)
    if (value?.trim()) filters[name] = value
  }
  return filters
}

const searched = ({ level, series, material, q }: LessonFilters) => ({
  level: level ?? null,
  series: series ?? null,
  material: material ?? null,
  search: q ?? null,
})

/** Un morceau de liste, lu au défilement ; une page entière reste entière, quoi que dise son adresse. */
function frameOf(c: AppContext): Frame {
  const frame = c.env?.page ? undefined : queryParam(c, "frame")
  return frame === "courses" || frame === "lessons" ? frame : null
}

function pageOf<Row>({ rows, page, pages, totalCount }: CourseCatalogPage, row: (given: CourseCatalogRow) => Row): LessonsPage<Row> {
  return { rows: rows.map(row), page, pages, total: totalCount }
}

const studentRow = ({ slug, name, subtitle, materialSlug, materialName, progress }: CourseCatalogRow): StudentLessonRow => ({
  slug,
  name,
  subtitle,
  materialSlug,
  materialName,
  progress,
})
const cardRow = (row: CourseCatalogRow): LessonCardRow => ({ ...studentRow(row), essentials: row.essentials })

async function studentCourses(c: AppContext, { actor, filters, page, frame }: ListRequest): Promise<Response> {
  const query = new CourseCatalogQuery()
  const audience = await studentAudience(actor)
  /** Les leçons d'une matière avec leurs notions : la matière demandée (gardée), sinon la dernière gardée, sinon la première. */
  const cards = async (materials: readonly NamedOption[]): Promise<LessonCardsPage | null> => {
    const { session } = c.var.cookies
    const requested = materials.find(({ slug }) => slug === filters.material)
    if (requested) session.set(LESSON_MATERIAL_KEY, requested.slug)
    const remembered = session.get(LESSON_MATERIAL_KEY)
    const material = requested ?? materials.find(({ slug }) => slug === remembered) ?? materials[0]
    if (!material) return null
    const { slug } = material
    const lessons = await query.call({ actor, material: slug, search: filters.q ?? null, audience, withEssentials: true, page })
    return { ...pageOf(lessons, cardRow), material: slug }
  }
  if (frame === "lessons") {
    const next = await cards(await query.studentMaterials({ audience }))
    return next ? c.json(next) : notFound(c)
  }

  const { material } = filters
  const found = await query.call({ actor, page, ...searched(filters), audience })
  const lessons: GroupedLessonsPage = { ...pageOf(found, studentRow), counts: found.materialCounts }
  if (frame) return c.json(lessons)

  const materials = await query.studentMaterials({ audience })
  const known =
    material === undefined ? undefined : (await new ReferentialOptionsQuery().call()).materials.find(({ slug }) => slug === material)
  const title = known ? { slug: known.slug, name: known.name } : null
  if (title && materials.some(({ slug }) => slug === title.slug))
    return c.json({ view: "material", filters, material: title, lessons: pageOf(found, studentRow) } satisfies CoursesModel)
  return c.json({
    view: "student",
    filters,
    title,
    hasClassroom: !audience.isEmpty,
    lessons,
    materials,
    cards: await cards(materials),
  } satisfies CoursesModel)
}

const teacherRow = ({ slug, name, subtitle, materialSlug, levelName, seriesName }: CourseCatalogRow): TeacherLessonRow => ({
  slug,
  name,
  subtitle,
  materialSlug,
  levelName,
  seriesName,
})

/** Une matière à la fois : celle de l'adresse si c'est une des siennes dans cet établissement, sinon la première. */
async function teacherCourses({ actor, filters: asked, page, frame }: ListRequest): Promise<CoursesModel | LessonsPage<TeacherLessonRow>> {
  const { audience, materials, materialIds } = await teacherScope(actor)
  const active = materials.find(({ slug }) => slug === asked.material) ?? materials[0]
  const { material: _, ...others } = asked
  const filters: LessonFilters = active ? { ...others, material: active.slug } : others
  const perPage = CourseCatalogQuery.TEACHER_PER_PAGE
  const found = await new CourseCatalogQuery().call({ actor, page, ...searched(filters), audience, materialIds, perPage })
  const lessons = pageOf(found, teacherRow)
  if (frame) return lessons
  return {
    view: "teacher",
    filters,
    levelLabel: filters.level === undefined ? null : levelLabel(await new ReferentialOptionsQuery().call(), filters),
    materials: materials.map(({ slug, name, shortname }) => ({ slug, name, shortname: shortname ?? "" })),
    hasClassroom: !audience.isEmpty,
    lessons,
  }
}

/** « Tle D » : le niveau de l'adresse, et sa série quand ce niveau la permet. */
function levelLabel({ levels, seriesByLevel }: ReferentialOptionsRow, filters: LessonFilters): string | null {
  const level = levels.find(({ slug }) => slug === filters.level)
  if (!level) return null
  const series = seriesByLevel.get(level.id)?.find(({ slug }) => slug === filters.series)
  return series ? `${level.name} ${series.name}` : level.name
}

async function staffCourses({ actor, filters, page, frame }: ListRequest): Promise<CoursesModel | LessonsPage<StaffLessonRow>> {
  const { isTeam } = actor
  const found = await new CourseCatalogQuery().call({ actor, page, ...searched(filters) })
  const lessons = pageOf(
    found,
    ({ slug, name, subtitle, materialName, materialCategory, levelName, seriesName, status }): StaffLessonRow => ({
      slug,
      name,
      subtitle,
      materialName,
      materialCategory,
      levelName,
      seriesName,
      ...(isTeam && { status }),
    }),
  )
  if (frame) return lessons
  const referential = await new ReferentialOptionsQuery().call()
  // Une série sert plusieurs niveaux : la liste la donne une fois, par nom.
  const allSeries = new Map([...referential.seriesByLevel.values()].flat().map((one) => [one.slug, one]))
  const options = {
    levels: referential.levels.map(option),
    series: [...allSeries.values()].map(option).sort((a, b) => (a.name < b.name ? -1 : 1)),
    materials: referential.materials.map(option),
  }
  return { view: "staff", filters, isTeam, options, lessons }
}

const option = ({ slug, name }: NamedOption): NamedOption => ({ slug, name })

/** Une leçon lue par son adresse : inconnue, d'un autre niveau, d'une autre matière ou non publiée, elle n'existe pas. */
async function readCourse(
  c: AppContext,
  courseSlug: string,
  show: (detail: CourseDetailRow) => Promise<Response | object>,
): Promise<Response> {
  const { actor } = c.var
  const detail = actor && (await new CourseDetailQuery().call({ slug: courseSlug, actor }))
  if (!detail) return notFound(c)
  const refusal = (await refuseOutOfLevel(c, { courseSlug })) ?? (await refuseOutOfMaterial(c, { courseSlug }))
  if (refusal) return refusal
  return sendResult(c, new ReadPublishedPolicy().call({ actor, content: detail.course }), () => show(detail))
}

/**
 * ADR-0113 §4.3 : ouvrir la leçon retient la lecture de ses notions publiées ; un préchargement n'est pas une ouverture.
 * Les Result sont ignorés exprès : le droit est déjà vérifié, et une panne est signalée par le use case sans bloquer la page.
 */
async function recordReads(c: AppContext, actor: Actor, { essentials }: CourseDetailRow): Promise<void> {
  if (isPrefetch(c)) return
  const repository = new EssentialRepository()
  const record = new RecordEssentialRead({
    reads: new EssentialReadRepository(),
    policy: new ReadPublishedPolicy(),
    reporter: errorReporter,
    isRecoverable: isOutage,
    clock: systemClock,
    eventLog: new EventLogRepository(),
  })
  for (const { slug } of essentials) {
    const essential = await repository.findBySlug({ slug })
    // Une notion supprimée pendant la lecture n'est plus à lire : la page s'affiche quand même.
    if (essential) await record.call({ actor, essential })
  }
}

/** Venu de « Fiches de révision », l'élève y retourne, à la même page de la liste ; null sinon. */
function revisionSheetsHref(c: AppContext): string | null {
  if (queryParam(c, "from") !== "revision_sheets") return null
  const page = queryParam(c, "page")
  return `/student/fiches${page && /^[1-9][0-9]{0,8}$/.test(page) ? `?page=${page}` : ""}`
}
