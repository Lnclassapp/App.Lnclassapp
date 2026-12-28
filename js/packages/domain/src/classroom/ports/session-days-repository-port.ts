import type { SessionDays } from "../entities/session-days.ts"

export interface SessionDaysRepositoryPort {
  /** Vide si non renseigné (aucune ligne). */
  for(input: { teacherId: number; classroomId: number }): Promise<SessionDays>
  /**
   * Remplace tous les jours de l'enseignant dans la classe, en une transaction ; [] revient à « non renseigné ». Ne touche à aucune
   * assignation. Un jour hors de 1..6 lève, rien n'est écrit. false : l'enseignant ne déclare plus la classe, rien n'est écrit et la
   * transaction de l'appelant reste saine.
   */
  replace(input: { teacherId: number; classroomId: number; weekdays: readonly number[]; at: Date }): Promise<boolean>
}
