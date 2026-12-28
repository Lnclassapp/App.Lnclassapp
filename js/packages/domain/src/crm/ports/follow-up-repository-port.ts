import type { Result } from "../../shared/result.ts"
import type { FollowUp } from "../entities/follow-up.ts"

export interface FollowUpRepositoryPort {
  /** La relance ouverte, avec son publicId. → not_found si interactionPublicId ne désigne aucun échange de cette école */
  create(input: { followUp: FollowUp; interactionPublicId?: string | null }): Promise<Result<FollowUp>>
  findByPublicId(input: { publicId: string }): Promise<FollowUp | null>
  /** Une relance déjà faite est rendue telle quelle, sans erreur. → not_found */
  complete(input: { publicId: string; byId: number; at: Date }): Promise<Result<FollowUp>>
  /** → not_found */
  reassign(input: { publicId: string; assigneeId: number }): Promise<Result<FollowUp>>
}
