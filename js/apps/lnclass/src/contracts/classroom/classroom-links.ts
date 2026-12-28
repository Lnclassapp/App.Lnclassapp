/** Le bloc « Inscrire vos élèves » d'une classe, à qui peut voir le lien (`linkShownTo`) ; aussi sur la page de la direction. */
export type ClassroomLinkModel = {
  publicId: string
  name: string
  /** L'adresse entière à copier : « https://…/c/<jeton> ». */
  joinUrl: string
  /** Comme il se lit : « K7M 4Q2 » ; copié sans espace. null : classe sans code. */
  joinCode: string | null
}
