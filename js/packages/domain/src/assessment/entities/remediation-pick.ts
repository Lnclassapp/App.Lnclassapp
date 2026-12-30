export type RemediationCandidate = { readonly id: number; readonly exerciseType: string }

/** L'exercice proposé pour lever une fiche à revoir (ADR-0101 §4.2). */
export const RemediationPick = {
  /** exercises : exercices publiés de la fiche, rangés par (position, id). Une « fixation » d'abord ; l'exercice raté en dernier recours. */
  call<T extends RemediationCandidate>({
    exercises,
    sourceExerciseId,
  }: {
    exercises: readonly T[]
    sourceExerciseId: number | null
  }): T | null {
    const others = exercises.filter(({ id }) => id !== sourceExerciseId)
    return others.find(({ exerciseType }) => exerciseType === "fixation") ?? others[0] ?? exercises[0] ?? null
  },
}
