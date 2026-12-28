import { describe, expect, it } from "vitest"
import { NotionPractice } from "../../../src/catalog/entities/notion-practice.ts"
import { PracticeGrading } from "../../../src/catalog/entities/practice-grading.ts"
import type { Json } from "./fixtures.ts"

/** Valeurs attendues calculées par le code Ruby : l'ordre montré à l'élève doit rester le même après le portage. */
const explanation = "Une explication assez longue."
const question = (question_type: string, answers: Json[], changes: Json = {}): Json => ({
  content: "q",
  question_type,
  explanation,
  answers,
  ...changes,
})
const answer = (content: string, changes: Json = {}): Json => ({ content, correct: true, ...changes })

const practice = NotionPractice.fromRaw({
  statement: "S",
  questions: [
    question("numeric", [answer("4,8")], { unit: "cm", tolerance: 0.01 }),
    question("single_choice", [answer("A"), answer("B", { correct: false }), answer("C", { correct: false })]),
    question("fill_blank", [answer("un", { blank: 0 }), answer("deux", { blank: 1 }), answer("2", { blank: 1 })], {
      content: "___ et ___",
    }),
    question("ordering", [answer("premier"), answer("second"), answer("dernier")]),
    question("matching", [
      answer("Paris", { match: "France" }),
      answer("Rome", { match: "Italie" }),
      answer("Dakar", { match: "Sénégal" }),
    ]),
    question("written", []),
  ],
})
if (practice === null) throw new Error("entraînement attendu")
const notion = { name: "N", practice }
const DIGEST = "a535d791285db9a6"
const GOOD = {
  0: { blanks: { 0: "4,8" } },
  1: { ids: ["0"] },
  2: { blanks: { 0: "un", 1: "2" } },
  3: { order: ["2", "0", "1"] },
  4: { order: ["2", "1", "0"] },
}

const grade = (responses: unknown) => {
  const result = new PracticeGrading().call({ notion, digest: DIGEST, responses })
  if (!result.ok) throw new Error(result.code)
  return [result.value.status, ...result.value.questions.map(({ verdicts }) => verdicts.join(" "))]
}

it("l'ordre montré suit l'empreinte ; un ordre ou un relier ne montre jamais sa solution", () => {
  expect([practice.digest, PracticeGrading.seed(DIGEST)]).toEqual([DIGEST, 677231014])
  expect(practice.questions.map((item) => PracticeGrading.displayIds(DIGEST, item))).toEqual([
    [0],
    [0, 2, 1],
    [2, 1, 0],
    [1, 2, 0],
    [2, 1, 0],
    [],
  ])
  const shown = PracticeGrading.shown(practice).questions
  expect(shown.map(({ answers }) => answers.map(({ content }) => content))).toEqual([
    [],
    ["A", "C", "B"],
    [],
    ["second", "dernier", "premier"],
    ["Dakar", "Rome", "Paris"],
    [],
  ])
  expect(shown.flatMap(({ answers }) => answers.map(({ correct }) => correct)).every((correct) => correct === null)).toBe(true)
})

describe("call", () => {
  it.each<[string, unknown, string[]]>([
    ["tout juste", GOOD, ["all_correct", "correct", "correct", "correct correct", "correct", "correct", ""]],
    ["rien de saisi", {}, ["incomplete", "blank", "blank", "blank blank", "blank", "blank", ""]],
    ["une saisie qui n'est pas une table", "x", ["incomplete", "blank", "blank", "blank blank", "blank", "blank", ""]],
    [
      "une case laissée vide",
      { ...GOOD, 2: { blanks: { 0: "un", 1: "" } } },
      ["incomplete", "correct", "correct", "correct blank", "correct", "correct", ""],
    ],
    [
      "une case fausse, un indice illisible, un ordre qui n'est pas une permutation",
      { ...GOOD, 1: { ids: ["x"] }, 2: { blanks: { 0: "un", 1: "trois" } }, 3: { order: ["0", "0", "1"] } },
      ["some_wrong", "correct", "wrong", "correct wrong", "wrong", "correct", ""],
    ],
  ])("%s", (_, responses, expected) => expect(grade(responses)).toEqual(expected))

  it("refuse un entraînement changé depuis l'affichage", () =>
    expect(new PracticeGrading().call({ notion, digest: "0", responses: {} })).toEqual({
      ...{ ok: false, code: "conflict" },
      errors: { base: ["changed"] },
    }))
})

it("correction : la bonne réponse de chaque question, sans verdict", () => {
  const { status, questions, notionName } = new PracticeGrading().correction({ notion })
  expect([status, notionName]).toEqual(["done", "N"])
  expect(questions.map(({ number, kindName, verdicts, expected }) => [number, kindName, verdicts, expected])).toEqual([
    [1, "numeric", [], ["4,8 cm"]],
    [2, "choice", [], ["A"]],
    [3, "fill_blank", [], ["un", "deux / 2"]],
    [4, "ordering", [], ["premier → second → dernier"]],
    [5, "matching", [], ["Paris → France ; Rome → Italie ; Dakar → Sénégal"]],
    [6, "written", [], []],
  ])
})
