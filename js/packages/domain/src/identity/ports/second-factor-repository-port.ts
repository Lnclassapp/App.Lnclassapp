export type SecondFactorState = { readonly confirmed: boolean; readonly backupCodesLeft: number }
export type SecondFactorEnrollment = { readonly secret: string; readonly provisioningUri: string }

/** Second facteur TOTP et codes de secours (ADR-0031). */
export interface SecondFactorRepositoryPort {
  /** → null sans aucun secret */
  stateFor(input: { userId: number }): Promise<SecondFactorState | null>
  /** Réutilise le secret non confirmé, sinon en tire un ; refuse si un secret est confirmé. */
  beginEnrollment(input: { userId: number; label: string | null }): Promise<SecondFactorEnrollment>
  /** ±1 pas ; refuse un pas ≤ last_used_step, puis l'enregistre. → pas accepté */
  verifyCode(input: { userId: number; code: string; now: Date }): Promise<number | null>
  /** Pose confirmed_at et remplace les codes de secours existants. → true */
  confirm(input: { userId: number; backupCodeDigests: readonly string[]; at: Date }): Promise<boolean>
  /** → vrai si un code inutilisé correspondait */
  consumeBackupCode(input: { userId: number; codeDigest: string; at: Date }): Promise<boolean>
  /** Supprime le secret et les codes. → true */
  reset(input: { userId: number }): Promise<boolean>
}
