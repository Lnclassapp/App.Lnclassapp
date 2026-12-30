import type { PinRecoveryCode } from "../entities/pin-recovery-code.ts"

/** Codes de récupération du PIN, un seul actif par compte (ADR-0032, 0036). */
export interface PinRecoveryRepositoryPort {
  /** Révoque le code actif précédent ; deux demandes au même instant passent l'une après l'autre. → true */
  issue(input: { userId: number; issuedById: number; codeDigest: string; expiresAt: Date; at: Date }): Promise<boolean>
  /** Ni utilisé ni révoqué. */
  activeFor(input: { userId: number }): Promise<PinRecoveryCode | null>
  /** Révoque à PinRecoveryCode.MAX_FAILED_ATTEMPTS. → nouveau compteur */
  recordFailure(input: { id: number; at: Date }): Promise<number>
  /** Pose used_at, une seule fois. → false : déjà utilisé ou révoqué, rien n'est écrit */
  consume(input: { id: number; at: Date }): Promise<boolean>
  /** Tous les codes du compte, actifs ou non (anonymisation). → codes supprimés */
  destroyAllFor(input: { userId: number }): Promise<number>
}
