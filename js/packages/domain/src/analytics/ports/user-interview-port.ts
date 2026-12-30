import type { UserInterview } from "../entities/user-interview.ts"

/** Le suivi d'entretien d'un utilisateur (une ligne par utilisateur). */
export interface UserInterviewPort {
  find(input: { userId: number }): Promise<UserInterview | null>
  /**
   * Verrou optimiste : null, sans rien écrire, si expectedUpdatedAt n'est plus la version de la ligne. null vaut « aucune ligne à
   * l'ouverture de la fiche » ; absent (ANY_VERSION en Ruby) : pas de contrôle de version.
   */
  save(input: { interview: UserInterview; expectedUpdatedAt?: Date | null }): Promise<UserInterview | null>
}
