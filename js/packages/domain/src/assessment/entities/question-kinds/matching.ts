import { isEmptyText, strip } from "../text.ts"
import { Blanks } from "./blanks.ts"
import { FillBlank } from "./fill-blank.ts"
import { isSameList, isSameSet, listOf, type QuestionKind } from "./question-kind.ts"

const PAIRS = { min: 3, max: 5 }

export const Matching = {
  PAIRS,
  AUTO_GRADED: true,
  INPUT: "display_order",
  INVALID: { display_order: ["incomplete_pairs"] },

  structureErrors({ answers }): string[] {
    const rights = answers.map(({ matchContent }) => strip(matchContent ?? ""))
    const errors: string[] = []
    if (answers.length < PAIRS.min || answers.length > PAIRS.max) errors.push("pairs_count")
    if (rights.some(isEmptyText)) errors.push("missing_match")
    if (FillBlank.hasDuplicates(rights)) errors.push("duplicate_match")
    if (FillBlank.hasDuplicates(answers.map(({ content }) => content))) errors.push("duplicate_left")
    return [...errors, ...Blanks.singleCaseErrors(answers)]
  },

  /** Une seule case : le verdict est celui de la question. */
  blankResults: (question, response): boolean[] => [Matching.isCorrect(question, response)],

  /** Pour chaque gauche, dans l'ordre des positions, l'identifiant de la droite choisie ; chacun une fois. */
  isWellFormed: (question, response): boolean => isSameSet(listOf(response), question.answerIds),

  /** La droite d'une paire est sur la même ligne que sa gauche : juste si chaque gauche a choisi sa propre ligne. */
  isCorrect: (question, response): boolean => isSameList(listOf(response), question.idsByPosition),
} as const satisfies QuestionKind & Record<string, unknown>
