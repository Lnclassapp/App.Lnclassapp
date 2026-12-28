// La même table que test/domain/entities/assessment/offline_grading_parity_test.rb : un écart avec Ruby casse ici.
import { describe, expect, test } from "vitest"
import { gradeCopy, gradeQuestion, pointsPercent, type Share, share } from "../src/index.ts"
import { questionNamed, table } from "./table.ts"

const TYPES = "true_false single_choice multiple_correct_2 multiple_correct_3 fill_blank numeric ordering matching select written notebook"

describe("la table partagée", () => {
  test("elle garde ses 82 cas et tous les types de question", () => {
    expect(table.questions.length).toBeGreaterThanOrEqual(73)
    expect(table.scores.length).toBeGreaterThanOrEqual(9)
    expect(new Set(table.questions.map((entry) => entry.question.question_type))).toEqual(new Set(TYPES.split(" ")))
    expect(table.questions.every((entry) => Object.keys(entry.expected).length > 0)).toBe(true)
  })

  test.each(table.questions)("cas « $name »", ({ question, response, expected }) => {
    expect(gradeQuestion(question, response)).toMatchObject(expected)
  })

  test.each(table.scores)("note « $name »", ({ cases, percent }) => {
    const graded: [string | number, Share][] = []
    for (const reference of cases) {
      const [, points, name = ""] = /^(?:@([^:]*):)?(.*)$/s.exec(reference) ?? []
      const found = questionNamed(name)
      const question = { ...found.question, points: points ?? found.question.points }
      const outcome = gradeQuestion(question, found.response)
      if (outcome.graded) graded.push([question.points, share(question, outcome)])
    }
    expect(pointsPercent(graded)).toBe(percent)
  })
})

describe("gradeCopy", () => {
  test("rend la note, les verdicts et les réponses à ranger, jamais une réponse vide ou mal formée", () => {
    const names = [
      "choix unique juste",
      "liste fausse",
      "choix unique deux cochés",
      "trou vide",
      "rédigée jamais notée",
      "cahier jamais noté",
    ]
    const questions = names.map((name, index) => ({ ...questionNamed(name).question, id: 11 + index }))
    const copy = gradeCopy(questions, {
      11: { display_order: ["1"] },
      12: { display_order: ["0"] },
      13: { display_order: ["1", "2"] },
      14: { response_text: "  " },
      15: { response_text: "Mon texte" },
      16: {},
    })

    expect(copy.percent).toBe(25)
    expect(copy.results.map((result) => result.verdict)).toEqual(["correct", "wrong", "wrong", "wrong", "unscored", "unscored"])
    expect(copy.answers).toEqual({ 11: { display_order: [1] }, 12: { display_order: [0] }, 15: { response_text: "Mon texte" } })
  })

  test("sans réponse, la question est vide et la note vaut 0", () => {
    const { question } = questionNamed("choix unique juste")
    for (const responses of [{}, null, undefined]) expect(gradeCopy([question], responses)).toMatchObject({ percent: 0, answers: {} })
  })
})

test("une réponse rédigée se compte en caractères, pas en demi-caractères : 2 000 emojis passent, 2 001 non", () => {
  const { question } = questionNamed("rédigée jamais notée")
  expect(gradeQuestion(question, { response_text: "😀".repeat(2000) }).well_formed).toBe(true)
  expect(gradeQuestion(question, { response_text: "😀".repeat(2001) }).well_formed).toBe(false)
})

test("plusieurs nombres : une espace insécable seule est une case vide, donc fausse, pas une saisie illisible", () => {
  const answers = [0, 1].map((blank) => ({ position: blank + 1, content: "4", correct: true, blank }))
  const question = { id: 1, question_type: "numeric", kind: "numeric", points: "1.0", answers }
  expect(gradeQuestion(question, { blanks: { "0": "4", "1": "\u00a0" } })).toMatchObject({
    well_formed: true,
    blank_results: [true, false],
  })
})
