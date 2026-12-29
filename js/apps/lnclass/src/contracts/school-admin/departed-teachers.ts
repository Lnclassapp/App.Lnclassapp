import type { Moment } from "#i18n/index.ts"
import type { TeacherMaterialModel } from "./teachers.ts"

export type DepartedTeacherModel = { publicId: string; name: string; materials: TeacherMaterialModel[]; detachedAt: Moment }
/** manageable : « Réintégrer » est offert. */
export type DepartedTeachersModel = {
  schoolName: string | null
  teachers: DepartedTeacherModel[]
  manageable: boolean
  rankNote: string | null
}
