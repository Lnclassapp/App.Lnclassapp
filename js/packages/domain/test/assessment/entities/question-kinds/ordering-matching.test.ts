import { describe, expect, test } from "vitest"
import { Answer } from "../../../../src/assessment/entities/answer.ts"
import type { Question } from "../../../../src/assessment/entities/question.ts"
import { Matching } from "../../../../src/assessment/entities/question-kinds/matching.ts"
import { Ordering } from "../../../../src/assessment/entities/question-kinds/ordering.ts"
import { questionOf } from "../helpers.ts"

// CA-7, ADR-0091 §4.2–4.3. Les ids ne suivent pas les positions : la bonne réponse est l'ordre des positions.
describe("ordre", () => {
  const steps = (count: number, content = (position: number) => `Étape ${position}`): Question =>
    questionOf(
      "ordering",
      Array.from({ length: count }, (_, index) => index + 1).map(
        (position) => new Answer({ id: 100 - position, position, content: content(position), correct: true }),
      ),
    )

  test("juste dans l'ordre des positions ; une seule étape mal placée, faux", () => {
    expect(steps(4).isCorrect([99, 98, 97, 96])).toBe(true)
    expect(steps(4).isCorrect([98, 99, 97, 96])).toBe(false)
    expect(steps(4).isCorrect([96, 97, 98, 99])).toBe(false)
  })

  test("bien formée : chaque étape une fois, aucune d'ailleurs", () => {
    expect(steps(4).isWellFormed([96, 98, 97, 99])).toBe(true)
    for (const ids of [[99, 98, 97], [99, 99, 97, 96], []]) expect(steps(4).isWellFormed(ids)).toBe(false)
    expect([Ordering.INPUT, Ordering.INVALID]).toEqual(["display_order", { display_order: ["wrong_order"] }])
  })

  test("structure : de trois à six étapes, distinctes", () => {
    expect(steps(3).structureErrors).toEqual([])
    expect(steps(6).structureErrors).toEqual([])
    expect(steps(2).structureErrors).toEqual(["steps_count"])
    expect(steps(7).structureErrors).toEqual(["steps_count"])
    expect(steps(3, () => "Étape").structureErrors).toEqual(["duplicate_steps"])
  })
})

// CA-8, ADR-0091 §4.2–4.3
describe("relier", () => {
  const pairs = (...list: [left: string, right: string][]): Question =>
    questionOf(
      "matching",
      list.map(
        ([content, matchContent], index) => new Answer({ id: 50 - index, position: index + 1, content, correct: true, matchContent }),
      ),
    )
  const three = pairs(["a", "1"], ["b", "2"], ["c", "3"])

  test("juste quand chaque gauche choisit sa propre ligne ; une paire fausse, faux", () => {
    expect(three.isCorrect([50, 49, 48])).toBe(true)
    expect(three.isCorrect([49, 50, 48])).toBe(false)
    expect(three.blankResults([50, 49, 48])).toEqual([true])
  })

  test("bien formée : chaque droite une fois", () => {
    expect(three.isWellFormed([48, 50, 49])).toBe(true)
    expect(three.isWellFormed([50, 50, 49])).toBe(false)
    expect(three.isWellFormed([50, 49])).toBe(false)
    expect([Matching.INPUT, Matching.INVALID]).toEqual(["display_order", { display_order: ["incomplete_pairs"] }])
  })

  test("structure : trois à cinq paires, chaque côté droit présent et unique", () => {
    const six = Array.from({ length: 6 }, (_, index): [string, string] => [`g${index}`, `d${index}`])
    expect(three.structureErrors).toEqual([])
    expect(pairs(["a", "1"], ["b", "2"]).structureErrors).toEqual(["pairs_count"])
    expect(pairs(...six).structureErrors).toEqual(["pairs_count"])
    expect(pairs(["a", "1"], ["b", " "], ["c", "3"]).structureErrors).toEqual(["missing_match"])
    expect(pairs(["a", "Été"], ["b", "ete"], ["c", "3"]).structureErrors).toEqual(["duplicate_match"])
    expect(pairs(["a", "1"], ["A", "2"], ["c", "3"]).structureErrors).toEqual(["duplicate_left"])
  })
})
