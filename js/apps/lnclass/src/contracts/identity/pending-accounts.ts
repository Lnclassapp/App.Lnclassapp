import type { SchoolSearchModel } from "#contracts/school/school-searches.ts"
import type { FormErrors } from "../classroom/class-picker.ts"

/**
 * Le compte sans accueil. L'envoi refusé de « Rejoindre cet établissement » (422, 429) rend ce même modèle avec ses errors.
 * school_join : l'enseignant sans établissement ni demande en attente, qui cherche le sien.
 */
export type PendingAccountModel =
  | { stage: "waiting"; who: "student" | "former_student" | "teacher" | "other"; errors: FormErrors }
  | { stage: "join_request"; status: "pending" | "rejected"; schoolName: string; errors: FormErrors }
  /** rejectedBy : l'établissement qui a refusé sa demande ; search null : trop de tentatives, rien n'est cherché. */
  | { stage: "school_join"; rejectedBy: string | null; search: SchoolSearchModel | null; errors: FormErrors }
