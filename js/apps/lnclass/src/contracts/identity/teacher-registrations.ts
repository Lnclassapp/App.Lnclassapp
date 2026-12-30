import { z } from "zod"
import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"
import type { FormErrors } from "../classroom/class-picker.ts"

/** L'inscription enseignant. Un envoi refusé (403, 422, 429) rend ce même modèle avec ses errors, jamais le code secret. */
export type TeacherRegistrationForm = {
  stage: "registration"
  /** Le numéro sans compte donné à la connexion : l'étape 1 n'est pas dessinée, l'étape 2 le rappelle. */
  entryContact: string | null
  /** Un lien encore valable : son établissement, ou le collègue qui parraine et laisse choisir l'établissement. */
  invite: { token: string; preview: { schoolName: string; drenaName: string } } | { token: string; sponsor: string } | null
  inviteInvalid: boolean
  /** Le numéro, tel que tapé, n'est rendu que là où il se tape. */
  values: {
    contact: string | null
    material_slug: string | null
    last_name: string | null
    first_name: string | null
    gender: string | null
  }
  materials: { slug: string; name: string }[]
  /** null quand le lien donne l'établissement. */
  search: SchoolSearchModel | null
  errors: FormErrors
}
/** rate_limited : un lien ouvert trop souvent ; ni formulaire, ni établissement. */
export type TeacherRegistrationModel = TeacherRegistrationForm | { stage: "rate_limited"; errors: FormErrors }

const text = z.string().nullish().catch(undefined)
/** params.expect : au moins un champ connu, sinon 400. */
export const TeacherRegistrationBody = z
  .object({
    last_name: text,
    first_name: text,
    gender: text,
    contact: text,
    pin: text,
    school_public_id: text,
    material_slug: text,
    invite_token: text,
  })
  .refine((fields) => Object.values(fields).some((value) => value !== undefined))
