/** L'aperçu d'un code de classe. preview null : code inconnu, classe archivée comprise (la page ne dit pas lequel). */
export type ClassroomCodeModel = {
  /** Trop de tentatives (429) : rien n'est cherché ni dit. */
  failed: boolean
  preview: { classroomName: string; schoolLabel: string; levelName: string; full: boolean } | null
}
