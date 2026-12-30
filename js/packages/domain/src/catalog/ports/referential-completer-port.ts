/** Ce qui a été créé (noms ; ids pour le barème), ce qui ne l'a pas été (« niveau 1ère »…) et les étapes interrompues, avec leur message. */
export type ReferentialCompletion = {
  readonly levels: readonly string[]
  readonly series: readonly string[]
  readonly pairs: readonly string[]
  readonly materials: readonly string[]
  readonly planEntries: readonly number[]
  readonly drenas: readonly string[]
  readonly conflicts: readonly string[]
  readonly interruptions: readonly string[]
}

/** Le référentiel de base d'un environnement d'essai (BaseReferential, barème des classes, 41 DRENA). */
export interface ReferentialCompleterPort {
  /** Crée ce qui manque, par slug ; ne modifie ni ne supprime rien. Une valeur unique déjà prise n'est pas créée. */
  complete(): Promise<ReferentialCompletion>
}
