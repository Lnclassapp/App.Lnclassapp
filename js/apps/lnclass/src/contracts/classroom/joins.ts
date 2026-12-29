import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import type { FormErrors } from "./class-picker.ts"
import type { StudentRegistrationModel } from "./student-registrations.ts"

/** La carte du lien : l'élève sans classe, ou une classe complète. preview null : trop d'ouvertures, rien n'est révélé. */
export type JoinModel = {
  stage: "join"
  /** L'élève connecté ; sinon un visiteur. */
  isStudent: boolean
  linkToken: string | null
  preview: { classroomName: string; schoolName: string; levelName: string; full: boolean; archived: boolean } | null
  errors: FormErrors
}

/** /c/<jeton> : le visiteur passe par l'entrée, puis s'inscrit, la classe déjà choisie. */
export type JoinPageModel = JoinModel | StudentEntryModel | StudentRegistrationModel
