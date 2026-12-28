export interface LearningDataEraserPort {
  /**
   * Efface ses sessions d'exercice, leurs réponses, ses badges, ses lacunes et ses fiches ouvertes (ADR-0090) ; aucune ligne d'un
   * autre élève n'est effacée. Appelé dans la transaction de l'anonymisation. → true
   */
  eraseFor(input: { studentId: number }): Promise<boolean>
}
