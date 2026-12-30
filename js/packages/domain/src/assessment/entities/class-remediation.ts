import { type RemediationCandidate, RemediationPick } from "./remediation-pick.ts"

const TARGET_LIMIT = 2

export const ClassRemediation = {
  TARGET_LIMIT,

  /**
   * rates : le taux de réussite de chaque question du devoir, null sans tentative. → les numéros (à partir de 1) des questions
   * les moins réussies, la plus faible d'abord ; une question sans tentative ou réussie par tous n'est pas une cible.
   */
  targets: ({ rates }: { rates: readonly (number | null)[] }): number[] =>
    rates
      .flatMap((rate, index) => (rate !== null && rate < 100 ? [{ rate, number: index + 1 }] : []))
      .sort((a, b) => a.rate - b.rate || a.number - b.number)
      .slice(0, TARGET_LIMIT)
      .map(({ number }) => number),

  /** L'exercice retenu par RemediationPick, jamais celui du devoir (la classe vient de le rendre). */
  pick<T extends RemediationCandidate>(input: { exercises: readonly T[]; assignedExerciseId: number }): T | null {
    const chosen = RemediationPick.call({ exercises: input.exercises, sourceExerciseId: input.assignedExerciseId })
    return chosen?.id === input.assignedExerciseId ? null : chosen
  },
}
