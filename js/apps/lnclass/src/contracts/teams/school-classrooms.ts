import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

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

export const SchoolClassroomBody = someField(
  z.object({
    level_slug: sentText,
    series_slug: sentText,
    name: sentText,
    max_students: z.union([z.string(), z.number()]).optional().catch(undefined),
  }),
)
