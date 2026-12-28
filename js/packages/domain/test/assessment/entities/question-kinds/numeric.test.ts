import { describe, expect, test } from "vitest"
import { Answer } from "../../../../src/assessment/entities/answer.ts"
import { Decimal } from "../../../../src/assessment/entities/decimal.ts"
import type { Question, QuestionFields } from "../../../../src/assessment/entities/question.ts"
import { Numeric } from "../../../../src/assessment/entities/question-kinds/numeric.ts"
import { inBlanks, questionOf } from "../helpers.ts"

const of = (values: string[], fields: Partial<QuestionFields> = {}): Question =>
  questionOf("numeric", inBlanks(values), { content: "Combien ?", ...fields })
const question = (value: string, fields: Partial<QuestionFields> = {}): Question => of([value], fields)

// ADR-0091 §4.3
describe("réponse chiffrée", () => {
  test.each([
    ["3,5", 3.5],
    [" 3.5 ", 3.5],
    ["\u22122", -2],
    ["-2", -2],
    ["1 000,25", 1000.25],
    ["1\u00a0000,25", 1000.25],
    ["12\u202f000", 12000],
    ["\u00a03,5\u202f\n", 3.5],
    // Le point est toujours décimal, jamais le séparateur des milliers.
    ["1.000", 1],
  ])("virgule ou point, moins ASCII ou Unicode, espaces des milliers : %j", (text, expected) => {
    const wanted = Decimal.from(expected)
    expect(wanted !== null && Numeric.parse(text)?.equals(wanted)).toBe(true)
  })

  test.each(["3,,5", "", " ", "abc", "3.", ",5", "--2", "2-", "1e3", "3,5,1", null])("une saisie illisible rend null : %j", (text) => {
    expect(Numeric.parse(text)).toBeNull()
  })

  // CA-5, CA-6
  test.each<[string, number | null, string, boolean]>([
    ["3,5", 0.1, "3.45", true],
    ["3,5", 0.1, "3,6", true],
    ["3,5", 0.1, "3.61", false],
    ["3,5", 0.1, "3.4", true],
    ["3,5", 0.1, "3.39", false],
    ["-2", null, "\u22122", true],
    ["3.5", null, "3,50", true],
    ["3.5", null, "3.51", false],
  ])("juste dans la marge, faux au-delà ; sans marge, la valeur exacte : %s ± %s, « %s »", (value, numericTolerance, response, correct) => {
    expect(question(value, { numericTolerance }).isCorrect(response)).toBe(correct)
  })

  test("une saisie illisible n'est pas une réponse : erreur de saisie, jamais « Mauvaise réponse »", () => {
    expect(question("3,5").isWellFormed("3,5")).toBe(true)
    expect(question("3,5").isWellFormed("3,,5")).toBe(false)
    expect(Numeric.INVALID).toEqual({ response_text: ["not_a_number"] })
  })

  test.each<[string[], number | null, string[]]>([
    [["-3,5"], 0, []],
    [["1", "2"], null, ["numeric_needs_one_value"]],
    [[], null, ["numeric_needs_one_value"]],
    [["trois"], null, ["numeric_value_unreadable"]],
    [["3"], -0.1, ["negative_tolerance"]],
    [["3"], 99999999.9999, []],
    [["3"], 1e30, ["tolerance_out_of_range"]],
    [["3"], 100000000, ["tolerance_out_of_range"]],
    [["3"], 0.00001, ["tolerance_out_of_range"]],
    [["3"], 0.0000001, ["tolerance_out_of_range"]],
    [["3"], Number.POSITIVE_INFINITY, ["tolerance_out_of_range"]],
  ])("structure : une seule valeur lisible, une marge positive ou nulle : %j ± %s", (values, numericTolerance, errors) => {
    expect(of(values, { numericTolerance }).structureErrors).toEqual(errors)
  })

  // ADR-0115 §4, CA-20
  test("l'unité est retirée de la fin de la réponse", () => {
    const cm = question("4,8", { unit: "cm" })

    for (const text of ["4,8", "4.8", "4,8 cm", "4,8cm", " 4,8 cm ", "4.8   cm"]) {
      expect([text, cm.isWellFormed(text), cm.isCorrect(text)]).toEqual([text, true, true])
    }
    expect(cm.isCorrect("4,9 cm")).toBe(false)
  })

  test("une autre unité, ou l'unité ailleurs qu'à la fin, est une saisie mal formée", () => {
    const cm = question("4,8", { unit: "cm" })

    for (const text of ["48 mm", "4,8 m", "cm 4,8", "4 cm 8", "cm", "4,8 cm cm", "4,8 CM"]) {
      expect([text, cm.isWellFormed(text)]).toEqual([text, false])
    }
    expect(question("4,8").isWellFormed("4,8 cm")).toBe(false)
  })

  // Menace I2 : l'unité est un texte, jamais un motif ; elle ne peut pas manger un chiffre de la réponse.
  test("une unité à métacaractères ne casse rien, une unité chiffrée est refusée à la structure", () => {
    const odd = question("4,8", { unit: "^$|(" })

    expect(odd.isWellFormed("4,8 ^$|(")).toBe(true)
    expect(odd.isWellFormed("4,8 cm")).toBe(false)
    expect(question("4,8", { unit: "0" }).structureErrors).toEqual(["unit_invalid"])
    expect(question("4", { unit: "0" }).isCorrect("40")).toBe(false)
    expect(question("40", { unit: "0" }).isCorrect("40")).toBe(true)
  })

  test("structure : unité de 10 caractères au plus, sans chiffre, signe ni séparateur décimal", () => {
    for (const unit of ["km/h", "m²", "a".repeat(10), "  "]) expect(question("4,8", { unit }).structureErrors).toEqual([])
    expect(question("4,8", { unit: "a".repeat(11) }).structureErrors).toEqual(["unit_too_long"])
    for (const unit of ["0", "m3", "-", "+", ",", ".", "\u2212"]) {
      expect([unit, question("4,8", { unit }).structureErrors]).toEqual([unit, ["unit_invalid"]])
    }
  })
})

// ADR cases §4
describe("réponse chiffrée à plusieurs cases", () => {
  const multi = (values: string[], fields: Partial<QuestionFields> = {}, blanks = values.map((_, index) => index)): Question =>
    questionOf(
      "numeric",
      values.map((content, index) => new Answer({ id: index + 1, position: index + 1, content, correct: true, blank: blanks[index] ?? 0 })),
      { content: "AN (cm) = ___  MN (cm) = ___", ...fields },
    )

  test("le verdict de chaque case, la marge et l'unité de la question pour toutes", () => {
    const two = multi(["3,5", "4"], { numericTolerance: 0.1, unit: "cm" })

    expect(two.blanks).toBe(2)
    expect(two.blankResults(["3,45 cm", "5"])).toEqual([true, false])
    expect(two.blankResults(["3,6", "4 cm"])).toEqual([true, true])
    expect(two.blankResults(["", "abc"])).toEqual([false, false])
    expect(two.isCorrect(["3,5", "4"])).toBe(true)
    expect(two.isCorrect(["3,5", "5"])).toBe(false)
  })

  test("une question à une case a un seul verdict, comme sa réponse", () => {
    expect(question("3,5").blankResults("3,5")).toEqual([true])
    expect(question("3,5").blankResults("3,7")).toEqual([false])
    expect(question("3,5").blankResults(["3,5"])).toEqual([true])
  })

  test("une réponse par case, une case vide est fausse, une saisie illisible est refusée", () => {
    const two = multi(["3,5", "4"])

    expect(two.isWellFormed(["3,5", ""])).toBe(true)
    for (const response of [["3,5"], ["3,5", "4", "5"], ["3,5", "4,,2"], "3,5"]) expect(two.isWellFormed(response)).toBe(false)
  })

  const markers = (count: number): string => Array(count).fill("___").join(" ")
  test.each<[string, string[], string | undefined, number[] | undefined, string[]]>([
    ["deux cases", ["3,5", "4"], undefined, undefined, []],
    ["six cases", [..."123456"], markers(6), undefined, []],
    ["un seul ___", ["3,5", "4"], "Un seul ___", undefined, ["blank_markers_mismatch"]],
    ["sans ___", ["3,5", "4"], "Sans case", undefined, ["blank_markers_mismatch"]],
    ["valeur illisible", ["3,5", "trois"], undefined, undefined, ["numeric_value_unreadable"]],
    ["deux valeurs dans une case", ["3,5", "4", "7"], markers(2), [0, 1, 1], ["numeric_needs_one_value"]],
    ["une case sans valeur", ["3,5", "4"], markers(3), [0, 2], ["blank_without_answer"]],
    ["sept cases", [..."1234567"], markers(7), undefined, ["too_many_blanks"]],
  ])("structure : %s", (_name, values, content, blanks, errors) => {
    expect(multi(values, content === undefined ? {} : { content }, blanks).structureErrors).toEqual(errors)
  })
})
