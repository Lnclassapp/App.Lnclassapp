import type { Result } from "../../shared/result.ts"
import type { JoinRequest } from "../entities/join-request.ts"

/** Voie de la validation ; « auto » : sans décideur, tant que la validation est en pause (ADR-0073). */
export type JoinRequestVia = "team" | "sponsor" | "auto"

/** Demandes d'enseignants inscrits sans code. */
export interface JoinRequestRepositoryPort {
  /**
   * Une seule demande par enseignant ; au plus maxPending en attente par école, compté et écrit sous verrou.
   * Refus : conflict, ou invalid { base: ["too_many_pending"] }.
   */
  create(input: { teacherId: number; schoolId: number; at: Date; maxPending: number }): Promise<Result<JoinRequest>>
  findByPublicId(input: { publicId: string }): Promise<JoinRequest | null>
  /** Sa demande tant qu'elle est en attente : un enseignant en attente ne rejoint pas par code (ADR-0071). */
  pendingFor(input: { teacherId: number }): Promise<JoinRequest | null>
  /** Décide une demande encore en attente et rattache l'enseignant (école principale), en une écriture. Refus : conflict { base: ["already_decided"] }. */
  approve(input: { id: number; decidedById: number | null; via: JoinRequestVia; at: Date }): Promise<Result>
  /** Refus : conflict { base: ["already_decided"] }. */
  reject(input: { id: number; decidedById: number; at: Date }): Promise<Result>
}
