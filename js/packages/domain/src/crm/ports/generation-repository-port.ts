import type { Result } from "../../shared/result.ts"
import type { Generation, GenerationErrorCode, GenerationKind } from "../entities/generation.ts"

/** Générations des modèles de langage ; une seule en cours par école et par type. */
export interface GenerationRepositoryPort {
  /** → conflict si une génération du même type est déjà en cours pour l'école */
  createPending(input: { generation: Generation }): Promise<Result<Generation>>
  findByPublicId(input: { publicId: string }): Promise<Generation | null>
  pendingFor(input: { schoolId: number; kind: GenerationKind }): Promise<Generation | null>
  /** Dernière génération terminée dont l'empreinte des entrées est inchangée. */
  latestDone(input: { schoolId: number; kind: GenerationKind; inputFingerprint: string | null }): Promise<Generation | null>
  /** → not_found, ou conflict si la génération n'est plus en attente (jamais écrasée) */
  complete(input: {
    publicId: string
    content: string
    model: string | null
    inputTokens: number | null
    outputTokens: number | null
    durationMs: number | null
  }): Promise<Result<Generation>>
  /** → not_found, ou conflict si la génération n'est plus en attente */
  markFailed(input: { publicId: string; errorCode: GenerationErrorCode; durationMs: number | null }): Promise<Result<Generation>>
  /**
   * Ferme (`failed`, « timeout ») les générations encore en attente créées avant `before`, et purge leur audio. schoolId / kind
   * null : toutes les écoles / tous les types. → nombre de lignes fermées
   */
  failStale(input: { schoolId: number | null; kind: GenerationKind | null; before: Date }): Promise<number>
}
