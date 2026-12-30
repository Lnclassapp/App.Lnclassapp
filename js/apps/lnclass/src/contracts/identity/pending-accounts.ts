import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"
import type { FormErrors } from "../classroom/class-picker.ts"

/**
 * Le compte sans accueil. L'envoi refusé de « Rejoindre cet établissement » (422, 429) rend ce même modèle avec ses errors.
 * school_join : l'enseignant sans établissement, qui cherche le sien sans attendre personne.
 */
export type PendingAccountModel =
  | { stage: "waiting"; who: "student" | "former_student" | "teacher" | "other"; errors: FormErrors }
  /** rejectedBy, pendingAt : l'établissement de sa demande refusée ou en attente ; search null : trop de tentatives, rien n'est cherché. */
  | { stage: "school_join"; rejectedBy: string | null; pendingAt: string | null; search: SchoolSearchModel | null; errors: FormErrors }
