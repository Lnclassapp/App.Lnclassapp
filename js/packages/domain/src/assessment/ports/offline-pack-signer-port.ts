export type OfflinePackClaims = {
  readonly studentId: number
  readonly exerciseId: number
  /** L'empreinte de version de l'exercice. */
  readonly digest: string
  readonly issuedAt: Date
}

export interface OfflinePackSignerPort {
  /** Le jeton, qui expire au bout de 30 jours. */
  sign(input: OfflinePackClaims): Promise<string>
  /** null : jeton falsifié, expiré, d'un autre but, illisible. */
  verify(input: { token: string }): Promise<OfflinePackClaims | null>
  /** true si le jeton est authentique mais passé les 30 jours (verify rend alors null) ; false s'il est altéré, d'un autre but ou encore valable. */
  isExpired(input: { token: string }): Promise<boolean>
}
