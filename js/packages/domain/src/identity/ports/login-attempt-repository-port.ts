export const LOGIN_ATTEMPT_KINDS = ["pin", "second_factor"] as const
export type LoginAttemptKind = (typeof LOGIN_ATTEMPT_KINDS)[number]

export type LoginFailures = { readonly count: number; readonly lastFailedAt: Date | null }

/** Journal des tentatives, base du verrouillage progressif (ADR-0031, 0032, 0050). */
export interface LoginAttemptRepositoryPort {
  /** contact normalisé si possible, brut sinon. → true */
  record(input: {
    contact: string
    userId: number | null
    ip: string | null
    succeeded: boolean
    kind: LoginAttemptKind
    at: Date
  }): Promise<boolean>
  /** Échecs de ce type depuis le dernier succès du contact (count 0 et lastFailedAt null si aucun). */
  consecutiveFailures(input: { contact: string; kind: LoginAttemptKind }): Promise<LoginFailures>
  /** Après un PIN réinitialisé. → lignes remises à zéro */
  clearFailures(input: { contact: string }): Promise<number>
  /** Suppression d'un compte : ses tentatives, et celles faites avec son numéro, gardent numéro et IP. → lignes supprimées */
  destroyAllFor(input: { userId: number; contact: string | null }): Promise<number>
}
