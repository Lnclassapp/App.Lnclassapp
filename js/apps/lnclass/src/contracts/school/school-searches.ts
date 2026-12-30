/** Les formulaires qui demandent un établissement : le préfixe de leurs champs. */
export type SchoolScope =
  "student_registration" | "student_classroom_choice" | "student_classroom_change" | "teacher_registration" | "school_join"

/** Une recherche part à 2 lettres ou chiffres ; la saisie est coupée à 80 caractères. */
export const SCHOOL_TERM = { min: 2, max: 80 } as const

export type SchoolRow = { publicId: string; name: string; drenaName: string }
/** more : il y en a plus de 20 ; la personne ajoute un mot. */
export type SchoolSearchResult = { rows: SchoolRow[]; more: boolean }
/** GET /schools/search ; result est null quand la saisie est trop courte. */
export type SchoolSearchReply = { result: SchoolSearchResult | null }
/** Le champ « Ton établissement » d'une page : l'établissement choisi, la saisie relue (`school_q`) et ses résultats. */
export type SchoolSearchModel = SchoolSearchReply & { chosen: SchoolRow | null; term: string | null }
