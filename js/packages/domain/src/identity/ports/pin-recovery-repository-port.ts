import type { PinRecoveryCode } from "../entities/pin-recovery-code.ts"

/** Codes de récupération du PIN, un seul actif par compte (ADR-0032, 0036). */
export interface PinRecoveryRepositoryPort {
  /** Révoque le code actif précédent. → true */
  issue(input: { userId: number; issuedById: number; codeDigest: string; expiresAt: Date; at: Date }): Promise<boolean>
  /** Ni utilisé ni révoqué. */
  activeFor(input: { userId: number }): Promise<PinRecoveryCode | null>
  /** Révoque à PinRecoveryCode.MAX_FAILED_ATTEMPTS. → nouveau compteur */
  recordFailure(input: { id: number; at: Date }): Promise<number>
  /** Pose used_at. → true */
  consume(input: { id: number; at: Date }): Promise<boolean>
  /** Tous les codes du compte, actifs ou non (anonymisation). → codes supprimés */
  destroyAllFor(input: { userId: number }): Promise<number>
}
