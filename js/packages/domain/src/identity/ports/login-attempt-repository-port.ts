export const LOGIN_ATTEMPT_KINDS = ["pin", "second_factor"] as const
export type LoginAttemptKind = (typeof LOGIN_ATTEMPT_KINDS)[number]

export type LoginAttempt = {
  /** Normalisé si possible, brut sinon. */
  readonly contact: string
  readonly userId: number | null
  readonly ip: string | null
  readonly kind: LoginAttemptKind
  readonly at: Date
}
/** failures : les échecs d'avant cet essai ; attemptId : null si l'essai est refusé (rien n'est écrit). */
export type AttemptClaim = { readonly attemptId: number | null; readonly failures: number }

/** Journal des tentatives, base du verrouillage progressif (ADR-0031, 0032, 0050). */
export interface LoginAttemptRepositoryPort {
  /**
   * Compte les échecs de ce type depuis le dernier succès du contact et, si isAllowed, écrit l'essai comme un échec : d'un seul
   * geste, un essai simultané du même contact attend son tour.
   */
  claim(input: LoginAttempt & { isAllowed: (failures: number) => boolean }): Promise<AttemptClaim>
  /** Le code était juste : l'essai devient un succès, qui remet le compteur à zéro. */
  confirm(input: { attemptId: number; userId: number }): Promise<boolean>
  /** L'essai n'a pas pu être évalué : il ne compte pas. */
  release(input: { attemptId: number }): Promise<boolean>
  /** Après un PIN réinitialisé. → lignes remises à zéro */
  clearFailures(input: { contact: string }): Promise<number>
  /** Suppression d'un compte : ses tentatives, et celles faites avec son numéro, gardent numéro et IP. → lignes supprimées */
  destroyAllFor(input: { userId: number; contact: string | null }): Promise<number>
}
