import { z } from "zod"
import { someField } from "./some-field.ts"

type Option = { slug: string; name: string }
/** GET /teams/schools/:school_public_id/classrooms/new */
export type NewSchoolClassroomModel = {
  schoolPublicId: string
  schoolName: string
  schoolYear: string
  levels: Option[]
  /** Les séries rangées sous leur niveau : seuls les couples ouverts. */
  seriesGroups: { level: string; series: Option[] }[]
  maxStudents: number
}

const text = z.string().optional()
export const SchoolClassroomBody = someField(
  z.object({ level_slug: text, series_slug: text, name: text, max_students: z.union([z.string(), z.number()]).optional() }),
)
