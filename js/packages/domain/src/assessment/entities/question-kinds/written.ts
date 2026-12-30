import { isEmptyText, lengthOf, strip } from "../text.ts"
import { Blanks } from "./blanks.ts"
import type { QuestionKind } from "./question-kind.ts"

const TEXT_MAX = 2000
const STARTER_MAX = 150
const CRITERIA_MAX = 8
const CRITERION_MAX = 150

/** Réponse rédigée : jamais notée par la machine (ADR-0115, D7). */
export const Written = {
  AUTO_GRADED: false,
  TEXT_MAX,
  STARTER_MAX,
  CRITERIA_MAX,
  CRITERION_MAX,
  INPUT: "response_text",
  INVALID: { response_text: ["invalid"] },

  /** Corrigé type (le champ explication) obligatoire, aucune proposition, grille de 8 critères de 150 caractères au plus. */
  structureErrors({ answers, explanation, starter, criteria }): string[] {
    const errors: string[] = []
    if (isEmptyText(explanation)) errors.push("explanation_required")
    if (answers.length > 0) errors.push("answers_not_allowed")
    errors.push(...Blanks.singleCaseErrors(answers))
    if (lengthOf(strip(starter ?? "")) > STARTER_MAX) errors.push("starter_too_long")
    return [...errors, ...Written.criteriaErrors(criteria)]
  },

  criteriaErrors(criteria: readonly string[]): string[] {
    const errors: string[] = []
    if (criteria.length > CRITERIA_MAX) errors.push("criteria_too_many")
    if (criteria.some((criterion) => lengthOf(strip(criterion)) > CRITERION_MAX)) errors.push("criteria_too_long")
    if (criteria.some(isEmptyText)) errors.push("criteria_blank")
    return errors
  },

  /** Du texte valide sans octet nul (PostgreSQL le refuse), de 2 000 caractères au plus ; vide permis. La vue l'échappe. */
  isWellFormed: (_question, text): boolean =>
    typeof text === "string" && text.isWellFormed() && lengthOf(text) <= TEXT_MAX && !text.includes("\0"),

  isCorrect: () => false,
  blankResults: () => [false],
} as const satisfies QuestionKind & Record<string, unknown>
