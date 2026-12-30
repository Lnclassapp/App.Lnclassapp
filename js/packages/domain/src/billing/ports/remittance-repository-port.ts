import type { Result } from "../../shared/result.ts"
import type { Remittance } from "../entities/remittance.ts"

/** Versements des points relais, écrits une fois, jamais modifiés ni supprimés. */
export interface RemittanceRepositoryPort {
  record(input: {
    relayPointId: number
    amountXof: number
    receivedAt: Date
    reference: string | null
    reason: string | null
    recordedById: number
  }): Promise<Result<Remittance>>
  /** Du plus récent au plus ancien. */
  forRelayPoint(input: { relayPointId: number }): Promise<Remittance[]>
}
