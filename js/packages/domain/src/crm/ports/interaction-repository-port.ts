import type { Result } from "../../shared/result.ts"
import type { Interaction } from "../entities/interaction.ts"

/** Journal des échanges d'une école : ajout seul, ni modification ni suppression. */
export interface InteractionRepositoryPort {
  /** Du plus récent au plus ancien. */
  recentForSchool(input: { schoolId: number; limit: number; offset: number }): Promise<Interaction[]>
  /** → not_found si contactPublicId ne désigne aucun contact de cette école */
  create(input: { interaction: Interaction; contactPublicId?: string | null }): Promise<Result<Interaction>>
}
