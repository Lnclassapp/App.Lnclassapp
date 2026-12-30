import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { Result } from "../../shared/result.ts"
import type { DeletionRequest } from "../entities/deletion-request.ts"

/** Demandes de suppression : une seule en attente par compte (ADR-0036, amendement 2). */
export interface DeletionRequestRepositoryPort {
  pendingFor(input: { userId: number }): Promise<DeletionRequest | null>
  /** Une demande déjà en attente, même écrite en concurrence, donne conflict { base: ["already_pending"] } sans casser la transaction. */
  record(input: { userId: number; requestedOn: CalendarDate; recordedById: number; at: Date }): Promise<Result<DeletionRequest>>
  /** Clôt la demande en attente. → la demande close, dans son nouvel état ; null s'il n'y en avait pas */
  close(input: { userId: number; status: "processed" | "cancelled"; closedById: number; at: Date }): Promise<DeletionRequest | null>
}
