export type SelectableClassroom = { publicId: string; name: string; declared: boolean }
export type SelectableLevel = { name: string; classrooms: SelectableClassroom[] }

/** « Quelles classes enseignez-vous ? » ; onboarded : la configuration est terminée, il n'y a plus de bouton « Terminer ». */
export type TeachingSelectionModel = {
  /** Le sigle, sinon le nom de l'établissement courant. */
  schoolLabel: string
  onboarded: boolean
  levels: SelectableLevel[]
  declaredCount: number
}
