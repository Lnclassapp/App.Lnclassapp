import type { FormErrors } from "../classroom/class-picker.ts"
import type { SchoolSearchModel } from "./school-searches.ts"

export type TeacherSchoolRow = { publicId: string; name: string; sigle: string | null; current: boolean }
/** « Mes établissements ». Un ajout refusé (422, 429) rend ce même modèle avec ses errors. */
export type TeacherSchoolsModel = {
  stage: "schools"
  schools: TeacherSchoolRow[]
  /** null au plafond, où rien ne s'ajoute. */
  search: SchoolSearchModel | null
  rateLimited: boolean
  errors: FormErrors
}
