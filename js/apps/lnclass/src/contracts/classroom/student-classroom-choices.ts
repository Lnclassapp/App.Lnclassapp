import { z } from "zod"
import type { ClassPickerModel, FormErrors } from "./class-picker.ts"

/**
 * « Choisis ta classe ». Un envoi refusé (403, 422, 429) rend ce même modèle avec ses errors : la page se redessine, d'où qu'il
 * parte (le code se tape aussi sur l'accueil).
 */
export type StudentClassroomChoiceModel = {
  linkInvalid: boolean
  /** Le code refusé, rendu à son champ ; null : la page n'a pas de champ de code. */
  joinCode: string | null
  picker: ClassPickerModel
  errors?: FormErrors
}

const text = z.string().nullish().catch(undefined)
/** params.expect : au moins un champ connu, sinon 400. */
export const StudentClassroomChoiceBody = z
  .object({
    drena_public_id: text,
    school_public_id: text,
    level_slug: text,
    classroom_public_id: text,
    join_code: text,
    school_q: text,
  })
  .refine(({ school_q: _, ...fields }) => Object.values(fields).some((value) => value !== undefined))
