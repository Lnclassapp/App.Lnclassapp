/** « À suivre » de l'accueil enseignant : la classe la plus urgente d'abord. */
export const FollowUpPriority = {
  /** Une classe sans élève n'a personne à relancer : jamais à suivre. */
  isToFollow: (input: { students: number; lateStudents: number; activeAssignments: number }): boolean =>
    input.students > 0 && (input.lateStudents > 0 || input.activeAssignments > 0),

  /** Clé de tri croissante : élèves en retard, décroissant ; puis exercices en cours, décroissant ; puis l'ordre des classes. */
  rank: (input: { lateStudents: number; activeAssignments: number; position: number }): readonly [number, number, number] => [
    -input.lateStudents,
    -input.activeAssignments,
    input.position,
  ],
}
