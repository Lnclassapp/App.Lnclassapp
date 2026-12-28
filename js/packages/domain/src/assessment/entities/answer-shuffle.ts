import { RubyRandom } from "./ruby-random.ts"

export const AnswerShuffle = {
  /**
   * Gelé : les identifiants triés, mélangés par la graine sessionId ^ questionId. Le changer fausserait la correction des
   * sessions déjà ouvertes. avoid : la solution d'un ordre ou d'un relier ; si le mélange la donne telle quelle, il tourne
   * d'un cran. Les choix ne passent jamais avoid.
   */
  for({ sessionId, questionId, ids, avoid = null }: AnswerShuffleInput): number[] {
    const shuffled = new RubyRandom(BigInt(sessionId) ^ BigInt(questionId)).shuffle([...ids].sort((a, b) => a - b))
    const solved = avoid !== null && shuffled.length > 1 && isSameList(shuffled, avoid)
    return solved ? [...shuffled.slice(1), ...shuffled.slice(0, 1)] : shuffled
  },

  /**
   * Une permutation de 0...n (indices d'affichage postés) rend les identifiants dans l'ordre de l'élève ; toute autre liste
   * (manquant, doublon, hors bornes) rend [], une réponse mal formée.
   */
  pick(shuffledIds: readonly number[], indices: readonly number[]): number[] {
    return indices.length === shuffledIds.length ? AnswerShuffle.select(shuffledIds, indices) : []
  },

  /** Les choix cochés, dans l'ordre posté ; un indice inconnu ou répété rend [], une réponse mal formée. */
  select(shuffledIds: readonly number[], indices: readonly number[]): number[] {
    const picked = indices.flatMap((index) => shuffledIds[index] ?? [])
    return picked.length === indices.length && new Set(indices).size === indices.length ? picked : []
  },
}

export type AnswerShuffleInput = {
  sessionId: number | bigint
  questionId: number | bigint
  ids: readonly number[]
  avoid?: readonly number[] | null
}

const isSameList = (left: readonly number[], right: readonly number[]): boolean =>
  left.length === right.length && left.every((id, index) => id === right[index])
