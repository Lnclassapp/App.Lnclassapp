import { z } from "zod"
import { someField } from "./some-field.ts"

type Option = { slug: string; name: string }
export type CourseOptions = {
  levels: Option[]
  /** Les séries ouvertes à chaque niveau ; un niveau sans série n'y est pas. */
  seriesGroups: { level: string; series: Option[] }[]
  materials: Option[]
}
export type CourseValues = {
  name: string
  subtitle: string | null
  level_slug: string | null
  series_slug: string | null
  material_slug: string | null
  content: string
}
export type NewCourseModel = { options: CourseOptions }
export type EditCourseModel = { slug: string; status: string; values: CourseValues; options: CourseOptions }
/** refused : des élèves se sont servis de la leçon. */
export type CourseDeletionModel = { slug: string; name: string; refused: boolean }

const field = z.string().optional()
export const CourseBody = someField(
  z.object({ name: field, subtitle: field, level_slug: field, series_slug: field, material_slug: field, content: field }),
)
