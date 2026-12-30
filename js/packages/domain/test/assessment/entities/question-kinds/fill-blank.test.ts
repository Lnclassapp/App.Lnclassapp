import { describe, expect, test } from "vitest"
import type { Question } from "../../../../src/assessment/entities/question.ts"
import { FillBlank } from "../../../../src/assessment/entities/question-kinds/fill-blank.ts"
import { inBlanks, questionOf } from "../helpers.ts"

const multi = (cases: string[][], content = cases.map(() => "___").join(" et ")): Question =>
  questionOf("fill_blank", inBlanks(...cases), { content })
const question = (...accepted: string[]): Question => multi([accepted], "La capitale économique de la Côte d'Ivoire est ___ .")

// CA-4, ADR-0091 §4.2–4.3
describe("texte à trous", () => {
  test.each([
    [["Abidjan"], "ABIDJAN  "],
    [["Côte d'Ivoire"], "  cote   d’ivoire"],
    [["Yamoussoukro", "Abidjan"], "abidjan"],
    [["Cœur"], "coeur"],
    [["Ex æquo"], "ex aequo"],
    [["Saint\u2011Louis"], "saint-louis"],
    [["x \u2212 1"], "x - 1"],
  ])("juste sans tenir compte des majuscules, accents, apostrophes ni espaces en trop : %j, « %s »", (accepted, response) => {
    expect(question(...accepted).isCorrect(response)).toBe(true)
  })

  test("une majuscule sigma finale devient σ, comme en Ruby", () => {
    expect(FillBlank.normalize("ΑΣ")).toBe("ασ")
  })

  test("une faute de frappe est fausse", () => {
    expect(question("Abidjan").isCorrect("Abidjn")).toBe(false)
    expect(question("Abidjan").isCorrect("Abidjan-Plateau")).toBe(false)
  })

  test("un texte vide n'est pas une réponse ; son erreur est celle du blanc", () => {
    expect(question("Abidjan").isWellFormed("x")).toBe(true)
    expect(question("Abidjan").isWellFormed("   ")).toBe(false)
    expect(FillBlank.INVALID).toEqual({ response_text: ["blank_text"] })
    expect(FillBlank.INPUT).toBe("response_text")
  })

  test("structure : `___` une seule fois, de une à cinq réponses acceptées", () => {
    expect(question("Abidjan").structureErrors).toEqual([])
    expect(question(..."abcde").structureErrors).toEqual([])
    expect(multi([["Abidjan"]], "Sans blanc.").structureErrors).toEqual(["blank_marker"])
    expect(multi([["Abidjan"]], "___ et ___").structureErrors).toEqual(["blank_marker"])
    expect(question().structureErrors).toEqual(["accepted_answers_count"])
    expect(question(..."abcdef").structureErrors).toEqual(["accepted_answers_count"])
    expect(question("Abidjan", " ABIDJAN ").structureErrors).toEqual(["duplicate_accepted"])
  })

  test("plusieurs cases : chaque case a ses réponses acceptées", () => {
    const two = multi([["Abidjan", "Yamoussoukro"], ["Côte d'Ivoire"]])

    expect(two.blanks).toBe(2)
    expect(two.blankResults(["abidjan", "cote d’ivoire"])).toEqual([true, true])
    expect(two.blankResults(["Côte d'Ivoire", "COTE D'IVOIRE"])).toEqual([false, true])
    expect(two.blankResults(["", "  "])).toEqual([false, false])
    expect(two.isCorrect(["Yamoussoukro", "côte d'ivoire"])).toBe(true)
    expect(two.isCorrect(["Abidjan", "Abidjan"])).toBe(false)
  })

  test("une question à une case a un seul verdict", () => {
    expect(question("Abidjan").blankResults("abidjan")).toEqual([true])
    expect(question("Abidjan").blankResults("Abidjn")).toEqual([false])
  })

  test("plusieurs cases : une réponse par case, une case vide est fausse sans refuser la copie", () => {
    const two = multi([["a"], ["b"]])

    expect(two.isWellFormed(["a", ""])).toBe(true)
    for (const response of [["a"], ["a", "b", "c"], "a"]) expect(two.isWellFormed(response)).toBe(false)
  })

  // CA-13
  test.each<[string, string[][], string | undefined, string[]]>([
    ["trois cases", [["a"], ["b"], ["c"]], undefined, []],
    ["cinq réponses", [[..."abcde"], ["f"]], undefined, []],
    ["un seul ___", [["a"], ["b"]], "Un ___ seul", ["blank_markers_mismatch"]],
    ["trois ___", [["a"], ["b"]], "___ ___ ___", ["blank_markers_mismatch"]],
    ["six réponses", [["a"], [..."abcdef"]], undefined, ["accepted_answers_count"]],
    ["doublon dans une case", [["a"], ["b", " B "]], undefined, ["duplicate_accepted"]],
    ["même réponse dans deux cases", [["a"], ["a"]], undefined, []],
    ["une case sans réponse", [["a"], [], ["c"]], undefined, ["blank_without_answer"]],
    ["sept cases", [..."abcdefg"].map((text) => [text]), undefined, ["too_many_blanks"]],
  ])("structure à plusieurs cases : %s", (_name, cases, content, errors) => {
    expect(multi(cases, content).structureErrors).toEqual(errors)
  })
})
