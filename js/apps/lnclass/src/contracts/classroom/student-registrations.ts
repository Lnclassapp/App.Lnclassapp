import { z } from "zod"
import type { ClassPickerModel, FormErrors } from "./class-picker.ts"

/** L'inscription élève. Un envoi refusé (403, 422, 429) rend ce même modèle avec ses errors, jamais les codes secrets. */
export type StudentRegistrationModel = {
  stage: "registration"
  /** Après l'entrée élève : numéro et code déjà donnés, deux étapes au lieu de trois. */
  isEntry: boolean
  linkInvalid: boolean
  rateLimited: boolean
  /** Le lien valable, dans des champs cachés ; null : la classe se choisit à l'étape 1. */
  link: { token: string; arrivalSource: string | null; inviteCode: string | null } | null
  /** La classe du lien, ou du code reconnu. */
  recap: { classroomName: string; schoolName: string } | null
  /** Le numéro, tel que tapé, n'est rendu que là où il se tape. */
  values: { last_name: string | null; first_name: string | null; gender: string | null; contact: string | null }
  /** null avec un lien : rien à choisir. */
  picker: ClassPickerModel | null
  errors: FormErrors
}

const text = z.string().nullish().catch(undefined)
const FIELDS = {
  last_name: text,
  first_name: text,
  gender: text,
  contact: text,
  pin: text,
  pin_confirmation: text,
  drena_public_id: text,
  school_public_id: text,
  level_slug: text,
  classroom_public_id: text,
  link_token: text,
  join_code: text,
  arrival_source: text,
  invite_code: text,
}
/** entry_mode : « 1 » sur un formulaire ouvert après l'entrée. */
export const SentStudentRegistration = z.object({ ...FIELDS, entry_mode: text, school_q: text })
/** params.expect : au moins un champ connu, sinon 400. */
export const StudentRegistrationBody = SentStudentRegistration.refine(({ entry_mode: _, school_q: __, ...fields }) =>
  Object.values(fields).some((value) => value !== undefined),
)
