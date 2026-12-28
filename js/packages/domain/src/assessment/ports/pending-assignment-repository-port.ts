export interface PendingAssignmentRepositoryPort {
  /**
   * Parmi ces exercices, ceux que l'élève doit encore rendre : une assignation active de sa classe principale (active), et aucune
   * copie terminée rattachée à cette assignation. Vide sans devoir à rendre.
   */
  pendingExercisePublicIds(input: { studentId: number; exercisePublicIds: readonly string[] }): Promise<Set<string>>
}
