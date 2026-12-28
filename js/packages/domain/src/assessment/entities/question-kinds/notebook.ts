import { isEmptyText } from "../text.ts"
import { Blanks } from "./blanks.ts"
import type { QuestionKind } from "./question-kind.ts"

/** Travail sur le cahier : aucune réponse à lire, jamais noté, un corrigé type en texte (ADR-0115 §4). */
export const Notebook = {
  AUTO_GRADED: false,
  INPUT: "none",
  INVALID: {},

  structureErrors({ answers, explanation }): string[] {
    const errors: string[] = []
    if (isEmptyText(explanation)) errors.push("explanation_required")
    if (answers.length > 0) errors.push("answers_not_allowed")
    return [...errors, ...Blanks.singleCaseErrors(answers)]
  },

  isWellFormed: () => true,
  isCorrect: () => false,
  blankResults: () => [false],
} as const satisfies QuestionKind
