import { describe, expect, test } from "vitest"
import { Answer } from "../../../../src/assessment/entities/answer.ts"
import { Question } from "../../../../src/assessment/entities/question.ts"
import { Select } from "../../../../src/assessment/entities/question-kinds/select.ts"
import { flagged, questionOf } from "../helpers.ts"

const select = (answers: Answer[], content = "Les points sont ___."): Question => questionOf("select", answers, { content })
const question = (...flags: boolean[]): Question => select(flagged(...flags))
const option = (id: number, content: string, correct: boolean, blank = 0): Answer =>
  new Answer({ id, position: id, content, correct, blank })
const oneOf = (count: number): boolean[] => Array.from({ length: count }, (_, index) => index === 0)

// ADR-0115 §4
describe("choix dans une liste", () => {
  test("corrigé automatiquement, la réponse est l'identifiant de la proposition choisie", () => {
    expect([Select.AUTO_GRADED, Select.INPUT, Select.INVALID]).toEqual([true, "answer_ids", { answer_ids: ["wrong_selection"] }])
    expect(Question.kindFor("select")).toBe(Select)
    expect(Question.kindNameFor("select")).toBe("select")
  })

  // CA-18
  test("juste si la proposition choisie est la correcte", () => {
    expect([[2], [1], [3]].map((ids) => question(false, true, false).isCorrect(ids))).toEqual([true, false, false])
  })

  test("bien formée : une seule proposition, de la question", () => {
    expect([[1], [], [1, 2], [99]].map((ids) => question(false, true).isWellFormed(ids))).toEqual([true, false, false, false])
  })

  test("structure : de 2 à 10 propositions, une seule correcte", () => {
    expect(question(...oneOf(2)).structureErrors).toEqual([])
    expect(question(...oneOf(10)).structureErrors).toEqual([])
    expect(question(...oneOf(11)).structureErrors).toEqual(["options_count"])
    expect(question(true).structureErrors).toEqual(["options_count"])
    expect(question(false, false).structureErrors).toEqual(["wrong_correct_count"])
    expect(question(true, true, false).structureErrors).toEqual(["wrong_correct_count"])
  })

  test("structure : le trou ___ est facultatif, mais une seule fois au plus", () => {
    expect(select(flagged(true, false), "Sans trou.").structureErrors).toEqual([])
    expect(select(flagged(true, false), "Un ___ trou.").structureErrors).toEqual([])
    expect(select(flagged(true, false), "Deux ___ et ___.").structureErrors).toEqual(["blank_marker"])
  })

  test("structure : propositions distinctes (casse, accents et espaces ignorés) et non vides", () => {
    expect(select([option(1, "Alignés", true), option(2, " aligNes ", false)]).structureErrors).toEqual(["duplicate_options"])
    expect(select([option(1, "Alignés", true), option(2, "  ", false)]).structureErrors).toEqual(["blank_option"])
  })
})

// ADR cases §4
describe("liste à plusieurs cases", () => {
  const multi = (cases: boolean[][], content = cases.map(() => "___").join(" puis ")): Question => {
    const flags = cases.flatMap((list, blank) => list.map((correct) => ({ correct, blank })))
    return select(
      flags.map(({ correct, blank }, index) => option(index + 1, `Choix ${index + 1}`, correct, blank)),
      content,
    )
  }
  const three = multi([oneOf(2), oneOf(2), oneOf(2)])
  const gap = three.with({ answers: three.answers.filter(({ blank }) => blank !== 1) })

  test("le verdict de chaque case, une proposition par case", () => {
    const two = multi([
      [false, true],
      [true, false, false],
    ])

    expect(two.blanks).toBe(2)
    expect(two.blankResults([2, 3])).toEqual([true, true])
    expect(two.blankResults([2, 4])).toEqual([true, false])
    expect(two.blankResults([null, null])).toEqual([false, false])
    expect(
      [
        [2, 3],
        [2, 4],
        [1, 3],
      ].map((ids) => two.isCorrect(ids)),
    ).toEqual([true, false, false])
    expect(Select.blankTexts(two, [2, null])).toEqual(["Choix 2", ""])
  })

  test("une question à une case a un seul verdict", () => {
    expect(question(false, true).blankResults([2])).toEqual([true])
    expect(question(false, true).blankResults([1])).toEqual([false])
  })

  test("bien formée si chaque proposition est de sa case ; une case peut rester vide", () => {
    const two = multi([
      [false, true],
      [true, false],
    ])

    expect(two.isWellFormed([2, 3])).toBe(true)
    expect(two.isWellFormed([null, 3])).toBe(true)
    for (const ids of [[3, 3], [2], [2, 3, 3], [2, "invalid_pick"]]) expect(two.isWellFormed(ids)).toBe(false)
  })

  test.each<[string, boolean[][], string | undefined, string[]]>([
    ["complète", [oneOf(2), [false, true, false]], undefined, []],
    ["un seul ___", [oneOf(2), oneOf(2)], "Un ___", ["blank_markers_mismatch"]],
    ["une case à une proposition", [oneOf(2), [true]], undefined, ["options_count"]],
    ["une case sans correcte", [oneOf(2), [false, false]], undefined, ["wrong_correct_count"]],
  ])("structure : %s", (_name, cases, content, errors) => {
    expect(multi(cases, content).structureErrors).toEqual(errors)
  })

  test("une case sans proposition correcte n'est jamais juste, quoi qu'on y choisisse", () => {
    expect(gap.blankResults([1, 3, 5])).toEqual([true, false, true])
    expect(gap.isCorrect([1, 3, 5])).toBe(false)
  })

  test("structure : une case sans proposition est refusée", () => {
    expect(gap.structureErrors).toEqual(["blank_without_answer"])
  })

  test("structure : les propositions d'une case sont distinctes, mais deux cases peuvent répéter la même", () => {
    const same = [option(1, "Vrai", true, 0), option(2, "Faux", false, 0), option(3, "Vrai", true, 1)]

    expect(select([...same, option(4, "Faux", false, 1)], "___ ___").structureErrors).toEqual([])
    expect(select([...same, option(4, "vrai", false, 1)], "___ ___").structureErrors).toEqual(["duplicate_options"])
  })
})
