import { z } from "zod"
import type { ClassPickerModel, FormErrors } from "./class-picker.ts"

/** « Changer de classe ». Une confirmation ou un envoi refusé (403, 409, 422, 429) rend ce modèle avec ses errors. */
export type StudentClassroomChangeModel = {
  linkInvalid: boolean
  current: { publicId: string; name: string; schoolName: string }
  picker: ClassPickerModel
  errors?: FormErrors
}

export type ClassroomSide = { name: string; levelName: string; schoolName: string }
/** Ce que le bouton « Oui » renvoie tel quel : le jeton du lien, ou les choix de la cascade. */
export type ClassroomChangeFields = { link_token: string } | Record<string, string>
export type ConfirmClassroomChangeModel = {
  current: ClassroomSide
  destination: ClassroomSide
  otherSchool: boolean
  viaLink: boolean
  fields: ClassroomChangeFields
}

const text = z.string().nullish().catch(undefined)
export const StudentClassroomChangeBody = z.object({
  link_token: text,
  drena_public_id: text,
  school_public_id: text,
  level_slug: text,
  classroom_public_id: text,
  school_q: text,
})
