export type LessonFile = {
  /** « chargement-automatique-<niveau>-<matière>-<fichier>.json » : il identifie la leçon d'un chargement à l'autre. */
  readonly importName: string
  /** L'empreinte du contenu tel que lu. */
  readonly checksumSha256: string
  /** Le fichier JSON, tel quel. */
  readonly content: string
  /** Le dossier de niveau (« tle-c », « 3eme »). */
  readonly levelDirectory: string
  /** Le cours porte au moins un sujet de devoir. */
  readonly subjects: boolean
}

/** Les leçons au format 3 du dépôt. */
export interface LessonSourcePort {
  /** Dans un ordre stable ; le use case choisit celles qu'il charge (AutomaticLoadStage). */
  lessons(): Promise<readonly LessonFile[]>
}
