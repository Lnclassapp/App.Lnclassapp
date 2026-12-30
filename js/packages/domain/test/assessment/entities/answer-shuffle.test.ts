import { describe, expect, test } from "vitest"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"

// ADR-0091 §4.4 et §5 : une session ouverte avant le chantier se reprend à l'identique. Ces valeurs, tirées de Ruby
// (ids.shuffle(random: Random.new(session ^ question))), ne doivent jamais changer.
describe("mélange des réponses", () => {
  const upTo = (count: number): number[] => Array.from({ length: count }, (_, index) => 101 + index)

  test.each<[number, number, number[], number[]]>([
    [7, 3, [13, 10, 12, 11], [10, 11, 13, 12]],
    [4242, 977, upTo(6), [103, 101, 104, 106, 105, 102]],
    // L'ancien mélange de SessionPlayQuery, sur des lignes [id, contenu] triées par id.
    [31, 8, [25, 24, 23, 22, 21], [25, 22, 21, 23, 24]],
    [4242, 977, upTo(10), [104, 109, 103, 108, 107, 101, 110, 106, 105, 102]],
    [1, 1, upTo(10), [103, 109, 105, 110, 102, 107, 108, 104, 101, 106]],
    // Au-delà de 32 bits, la graine de Ruby tient en deux mots.
    [4294967299, 12, upTo(10), [105, 109, 101, 110, 104, 108, 103, 107, 106, 102]],
    [8589934595, 40, upTo(4), [103, 102, 101, 104]],
    [Number.MAX_SAFE_INTEGER, 77, upTo(10), [108, 103, 106, 104, 109, 107, 102, 101, 110, 105]],
  ])("figé pour la session %i et la question %i", (sessionId, questionId, ids, expected) => {
    expect(AnswerShuffle.for({ sessionId, questionId, ids })).toEqual(expected)
  })

  // ADR-0091 §4.4 : l'ordre et relier ne s'affichent jamais déjà résolus ; un cran de rotation suffit.
  test("avec avoid, jamais la solution, pour 2 000 graines ; sans avoid, il ne change pas", () => {
    const ids = [11, 12, 13]
    const seeds = Array.from({ length: 2000 }, (_, index) => index + 1)
    const isSolved = (sessionId: number, avoid?: number[]): boolean =>
      AnswerShuffle.for({ sessionId, questionId: 7, ids, ...(avoid && { avoid }) }).join() === ids.join()

    expect(seeds.filter((seed) => isSolved(seed, ids))).toEqual([])
    const identity = seeds.find((seed) => isSolved(seed)) ?? 0
    expect(identity).toBe(1)
    expect(AnswerShuffle.for({ sessionId: identity, questionId: 7, ids, avoid: ids })).toEqual([12, 13, 11])
    expect(AnswerShuffle.for({ sessionId: 1, questionId: 7, ids: [42], avoid: [42] })).toEqual([42])
  })

  test("les indices d'une permutation désignent les identifiants, dans l'ordre de l'élève", () => {
    expect(AnswerShuffle.pick([10, 11, 13, 12], [2, 0, 3, 1])).toEqual([13, 10, 12, 11])
  })

  test("un indice manquant, en double ou hors bornes rend une réponse vide, donc mal formée", () => {
    for (const indices of [
      [0, 1],
      [0, 0, 1],
      [0, 1, 3],
      [0, 1, -1],
    ])
      expect(AnswerShuffle.pick([10, 11, 13], indices)).toEqual([])
  })
})
