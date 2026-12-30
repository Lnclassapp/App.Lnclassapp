import type { Illustration } from "../entities/illustration.ts"

/** Une illustration n'est jamais supprimée : retirée, elle sort du choix et reste rendue sur les annonces qui la portent (ADR-0081 §4.3). */
export interface IllustrationRepositoryPort {
  findByPublicId(input: { publicId: string }): Promise<Illustration | null>
  /** Le choix des auteurs : les illustrations non retirées, la plus ancienne d'abord (date d'ajout, puis id). */
  available(): Promise<Illustration[]>
  /** Retirées comprises, en une requête ; un id inconnu est absent du résultat. */
  findAllByIds(input: { ids: readonly number[] }): Promise<Map<number, Illustration>>
  /** illustration : sans id ; son publicId est tiré ici s'il est null. Ses formes sont écrites telles quelles. */
  create(input: { illustration: Illustration }): Promise<Illustration>
  /** Écrit le seul nom. → null : id inconnu. */
  rename(input: { id: number; name: string }): Promise<Illustration | null>
  /** Pose retired_at ; une illustration déjà retirée garde sa première date. → null : id inconnu. */
  retire(input: { id: number; at: Date }): Promise<Illustration | null>
  /** À appeler DANS la transaction de l'ajout : verrouille la bibliothèque jusqu'à sa fin, sans bloquer sa lecture. */
  lockLibrary(): Promise<true>
}
