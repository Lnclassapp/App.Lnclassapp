import type { RevisionLessonModel } from "./revision-sheets.ts"
import type { PrepareModel, TeacherLessonModel } from "./sheets.ts"

/** Les filtres gardés dans l'adresse ; un filtre vide n'y est pas. */
export type LessonFilters = { level?: string; series?: string; material?: string; q?: string }
export type NamedOption = { slug: string; name: string }

type LessonBase = { slug: string; name: string; subtitle: string | null; materialSlug: string }
export type LessonProgress = "new" | "started" | "done"
/** Une leçon de l'élève : une tuile d'une matière, une ligne de la liste. */
export type StudentLessonRow = LessonBase & { materialName: string; progress: LessonProgress }
/** `review` : une lacune en attente de cet élève sur la notion. */
export type LessonNotionRow = { slug: string; name: string; review: boolean }
export type LessonCardRow = StudentLessonRow & { essentials: LessonNotionRow[] }
export type TeacherLessonRow = LessonBase & { levelName: string; seriesName: string | null }
/** `status` : pour l'équipe seulement. */
export type StaffLessonRow = Omit<LessonBase, "materialSlug"> & {
  materialName: string
  materialCategory: string
  levelName: string
  seriesName: string | null
  status?: string
}

export type LessonsPage<Row> = { rows: Row[]; page: number; pages: number; total: number }
/** `counts` : les leçons de chaque matière sur toute la recherche, pas seulement la page. */
export type GroupedLessonsPage = LessonsPage<StudentLessonRow> & { counts: Record<string, number> }
/** Les leçons d'une matière avec leurs notions (ordinateur) ; `material` : la matière lue, gardée par la page suivante. */
export type LessonCardsPage = LessonsPage<LessonCardRow> & { material: string }

/** L'élève : la matière demandée dans l'adresse, si elle est l'une des siennes. */
export type StudentMaterialModel = {
  view: "material"
  filters: LessonFilters
  material: NamedOption
  lessons: LessonsPage<StudentLessonRow>
}
/** L'élève : toutes ses matières. `title` : la matière de l'adresse, connue mais pas des siennes ; `cards` : null sans matière. */
export type StudentCoursesModel = {
  view: "student"
  filters: LessonFilters
  title: NamedOption | null
  hasClassroom: boolean
  lessons: GroupedLessonsPage
  materials: NamedOption[]
  cards: LessonCardsPage | null
}
/** L'enseignant : une de ses matières à la fois, `filters.material` ; `levelLabel` : « Tle D », null sans niveau connu dans l'adresse. */
export type TeacherCoursesModel = {
  view: "teacher"
  filters: LessonFilters
  levelLabel: string | null
  /** `shortname` : vide sans libellé court. */
  materials: (NamedOption & { shortname: string })[]
  hasClassroom: boolean
  lessons: LessonsPage<TeacherLessonRow>
}
/** L'équipe et la direction : tout le programme, filtré. */
export type StaffCoursesModel = {
  view: "staff"
  filters: LessonFilters
  isTeam: boolean
  options: { levels: NamedOption[]; series: NamedOption[]; materials: NamedOption[] }
  lessons: LessonsPage<StaffLessonRow>
}
/** GET /courses. */
export type CoursesModel = StudentMaterialModel | StudentCoursesModel | TeacherCoursesModel | StaffCoursesModel

type LessonHeading = {
  slug: string
  name: string
  subtitle: string | null
  levelName: string
  seriesName: string | null
  materialName: string
}
/** GET /courses/:slug. */
export type CourseModel =
  | { view: "student"; course: LessonHeading & { materialSlug: string }; hasRevision: boolean; prepare: PrepareModel }
  | { view: "teacher"; courseSlug: string; materialSlug: string; lesson: TeacherLessonModel }
  | {
      view: "staff"
      course: LessonHeading & { materialCategory: string }
      /** Pour l'équipe seulement ; null ailleurs. */
      status: string | null
      revision: RevisionLessonModel | null
      prepare: PrepareModel
    }
/** GET /courses/:course_slug/fiche, pour l'élève et l'enseignant. */
export type CourseSheetModel = { name: string; backHref: string; revision: RevisionLessonModel | null }

type Query = LessonFilters & { page?: number; after_material?: string | undefined }
/** courses_path : les paramètres vides disparaissent, les autres vont dans l'ordre alphabétique, comme en Rails. */
export function coursesPath({ after_material, level, material, page, q, series }: Query = {}): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ after_material, level, material, page, q, series }))
    if (value !== undefined) query.set(name, String(value))
  return `/courses${query.size > 0 ? `?${query}` : ""}`
}
