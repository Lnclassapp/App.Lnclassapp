import { randomInt } from "node:crypto"

export type PinRecoveryCodeStatus = "revoked" | "expired" | "usable"
export type PinRecoveryCodeFields = {
  readonly id: number
  readonly userId: number
  readonly codeDigest: string
  readonly expiresAt: Date
  readonly failedAttempts?: number
  readonly usedAt?: Date | null
  readonly revokedAt?: Date | null
}

export class PinRecoveryCode {
  /** 15 minutes, en millisecondes. */
  static readonly TTL = 15 * 60_000
  static readonly LENGTH = 8
  /** Le canal écrit dans pin_reset_requested et pin_reset_completed : le code de récupération est aujourd'hui le seul chemin. */
  static readonly CHANNEL = "recovery_code"
  static readonly MAX_FAILED_ATTEMPTS = 5

  readonly id: number
  readonly userId: number
  readonly codeDigest: string
  readonly expiresAt: Date
  readonly failedAttempts: number
  readonly usedAt: Date | null
  readonly revokedAt: Date | null

  constructor(fields: PinRecoveryCodeFields) {
    this.id = fields.id
    this.userId = fields.userId
    this.codeDigest = fields.codeDigest
    this.expiresAt = fields.expiresAt
    this.failedAttempts = fields.failedAttempts ?? 0
    this.usedAt = fields.usedAt ?? null
    this.revokedAt = fields.revokedAt ?? null
  }

  static generate(): string {
    return String(randomInt(10 ** PinRecoveryCode.LENGTH)).padStart(PinRecoveryCode.LENGTH, "0")
  }

  /** Un code utilisé, révoqué ou épuisé est « revoked » ; un code périmé est « expired ». */
  status({ now }: { now: Date }): PinRecoveryCodeStatus {
    if (this.usedAt || this.revokedAt || this.failedAttempts >= PinRecoveryCode.MAX_FAILED_ATTEMPTS) return "revoked"
    return now >= this.expiresAt ? "expired" : "usable"
  }
}
