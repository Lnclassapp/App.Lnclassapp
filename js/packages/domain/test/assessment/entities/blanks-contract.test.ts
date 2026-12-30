import { afterEach, expect, test, vi } from "vitest"
import { Answer } from "../../../src/assessment/entities/answer.ts"
import { Question } from "../../../src/assessment/entities/question.ts"
import { QuestionAttempt } from "../../../src/assessment/entities/question-attempt.ts"
import { Choice } from "../../../src/assessment/entities/question-kinds/choice.ts"
import { questionOf, sessionOf } from "./helpers.ts"

const answer = (fields: { blank?: number } = {}): Answer => new Answer({ id: 1, position: 1, content: "4", correct: true, ...fields })

afterEach(() => void vi.restoreAllMocks())

test("une réponse sans case est celle de la case 0", () => {
  expect([answer().blank, answer({ blank: 3 }).blank]).toEqual([0, 3])
})

test("le nombre de cases est la plus haute case plus un, 1 sans réponse", () => {
  const lists = [[], [answer()], [answer(), answer({ blank: 1 })], [answer({ blank: 5 })]]
  expect(lists.map((answers) => questionOf("numeric", answers).blanks)).toEqual([1, 1, 2, 6])
})

test("la question porte son indice, absent par défaut", () => {
  expect(questionOf("numeric", []).hint).toBeNull()
  expect(questionOf("numeric", [], { hint: "Pense à Thalès." }).hint).toBe("Pense à Thalès.")
})

test("un type inconnu ne juge rien : il lève", () => {
  const poem = questionOf("poem", [])
  expect(() => poem.blankResults([])).toThrow("poem")
  expect(() => poem.isWellFormed([])).toThrow("poem")
  expect(() => poem.isCorrect([])).toThrow("poem")
})

test("les règles du type sont appelées avec la question et la réponse", () => {
  const blankResults = vi.fn(() => [true])
  vi.spyOn(Question, "kindFor").mockReturnValue({ ...Choice, blankResults })
  const question = questionOf("numeric", [answer()])

  expect(question.blankResults(["4"])).toEqual([true])
  expect(blankResults).toHaveBeenCalledWith(question, ["4"])
})

test("une tentative et une copie ont leurs cases et leurs indices vides par défaut", () => {
  const attempt = new QuestionAttempt({ sessionId: 1, questionId: 2, selectedAnswerIds: [], correct: true, answeredAt: new Date() })

  expect(attempt).toMatchObject({ responseText: null, blankResponses: [], blankResults: [], unanswered: false })
  expect(sessionOf().hintedQuestionIds).toEqual([])
  expect(sessionOf().with({ hintedQuestionIds: [7] }).hintedQuestionIds).toEqual([7])
})
