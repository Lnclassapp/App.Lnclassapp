import { Blanks } from "./blanks.ts"
import { FillBlank } from "./fill-blank.ts"
import { isSameList, isSameSet, listOf, type QuestionKind } from "./question-kind.ts"

const STEPS = { min: 3, max: 6 }

export const Ordering = {
  STEPS,
  AUTO_GRADED: true,
  INPUT: "display_order",
  INVALID: { display_order: ["wrong_order"] },

  /** Deux étapes de même texte rendraient l'ordre ambigu : l'élève ne saurait laquelle est laquelle. */
  structureErrors({ answers }): string[] {
    const errors: string[] = []
    if (answers.length < STEPS.min || answers.length > STEPS.max) errors.push("steps_count")
    if (FillBlank.hasDuplicates(answers.map(({ content }) => content))) errors.push("duplicate_steps")
    return [...errors, ...Blanks.singleCaseErrors(answers)]
  },

  /** Une seule case : le verdict est celui de la question. */
  blankResults: (question, response): boolean[] => [Ordering.isCorrect(question, response)],

  /** Les identifiants, reconstitués par AnswerShuffle dans l'ordre de l'élève ; chaque étape une fois. */
  isWellFormed: (question, response): boolean => isSameSet(listOf(response), question.answerIds),

  isCorrect: (question, response): boolean => isSameList(listOf(response), question.idsByPosition),
} as const satisfies QuestionKind & Record<string, unknown>
