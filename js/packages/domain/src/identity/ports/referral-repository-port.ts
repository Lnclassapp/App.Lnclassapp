import type { Result } from "../../shared/result.ts"

/** schoolId : école principale du parrain ; schoolActive : cette école est active. */
export type Referrer = { readonly userId: number; readonly schoolId: number | null; readonly schoolActive: boolean }
export type ReferralSource = "link" | "sponsor"

/** Parrainage : parrain d'un jeton, filleul (un seul parrain), partage d'un lien (ADR-0063). */
export interface ReferralRepositoryPort {
  findReferrer(input: { token: string }): Promise<Referrer | null>
  /** Jeton de parrainage d'un enseignant ; null sans profil enseignant. */
  referralTokenFor(input: { userId: number }): Promise<string | null>
  /** → conflict si le filleul a déjà un parrain */
  recordReferral(input: {
    referrerId: number | null
    refereeId: number
    schoolId: number | null
    source: ReferralSource
    at: Date
  }): Promise<Result>
  /** channel ∈ ShareChannel.ALL */
  recordShare(input: { userId: number; channel: string; at: Date }): Promise<Result>
}
