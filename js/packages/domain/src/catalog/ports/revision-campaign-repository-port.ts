import type { Result } from "../../shared/result.ts"
import type { RevisionCampaign } from "../entities/revision-campaign.ts"

/** Campagnes de révision, leur adresse courte et l'historique de leurs groupes WhatsApp. */
export interface RevisionCampaignRepositoryPort {
  find(input: { publicId: string }): Promise<RevisionCampaign | null>
  /** shortPath : normalisé. */
  findByShortPath(input: { shortPath: string }): Promise<RevisionCampaign | null>
  /** Les adresses déjà prises de la forme rN (la suite automatique). */
  autoShortPaths(): Promise<readonly string[]>
  /** L'id de la notion si elle et sa leçon sont publiées. */
  publishableNotionId(input: { slug: string }): Promise<number | null>
  /** En préparation. Refus : conflict { short_path: ["taken"] }. */
  create(input: {
    essentialId: number | null
    shortPath: string
    invite: string
    authorId: number
    at: Date
  }): Promise<Result<RevisionCampaign>>
  /** Refus : conflict { short_path: ["taken"] }. */
  updateShortPath(input: { id: number; shortPath: string }): Promise<Result<RevisionCampaign>>
  /** publishedAt : null garde la date de première publication. */
  changeStatus(input: { id: number; status: "active" | "closed"; publishedAt?: Date | null }): Promise<RevisionCampaign>
  /** Le nouveau groupe devient le groupe servi ; les anciens restent pour l'historique des clics. */
  addDestination(input: { id: number; invite: string; authorId: number; at: Date }): Promise<RevisionCampaign>
}
