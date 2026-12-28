import { Blanks } from "./blanks.ts"
import { isSameSet, listOf, type QuestionKind } from "./question-kind.ts"

const EXPECTED: Readonly<Record<string, number>> = { true_false: 1, single_choice: 1, multiple_correct_2: 2, multiple_correct_3: 3 }

export const Choice = {
  EXPECTED,
  AUTO_GRADED: true,
  INPUT: "answer_ids",
  INVALID: { answer_ids: ["wrong_selection"] },

  /** Hors Vrai/Faux, au moins une proposition incorrecte s'ajoute aux correctes : N correctes → N + 1 propositions. */
  structureErrors({ questionType, answers }): string[] {
    const expected = EXPECTED[questionType]
    if (expected === undefined) throw new Error(`type de choix inconnu : ${questionType}`)

    const isTrueFalse = questionType === "true_false"
    const errors: string[] = []
    if (isTrueFalse && answers.length !== 2) errors.push("true_false_needs_two_answers")
    if (!isTrueFalse && answers.length <= expected) errors.push("too_few_answers")
    if (answers.filter(({ correct }) => correct).length !== expected) errors.push("wrong_correct_count")
    return [...errors, ...Blanks.singleCaseErrors(answers)]
  },

  /** Une seule case : le verdict est celui de la question. */
  blankResults: (question, response): boolean[] => [Choice.isCorrect(question, response)],

  /** Nombre attendu de propositions distinctes, toutes de cette question. */
  isWellFormed(question, response): boolean {
    const ids = listOf(response)
    const known: readonly unknown[] = question.answerIds
    return new Set(ids).size === ids.length && ids.length === question.expectedCount && ids.every((id) => known.includes(id))
  },

  isCorrect: (question, response): boolean => isSameSet(listOf(response), question.correctAnswerIds),
} as const satisfies QuestionKind & { EXPECTED: typeof EXPECTED }
