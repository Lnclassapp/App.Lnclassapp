import { charLength, type Hash, squish, toText } from "./ruby-text.ts"

type Fault = readonly [code: string, params: Hash]

/** Une règle de structure se rapporte à l'énoncé, à la marge… ; toute autre, aux réponses. */
const RULE_KEYS: ReadonlyMap<string, string> = new Map([
  ["blank_marker", "content"],
  ["negative_tolerance", "tolerance"],
  ["tolerance_out_of_range", "tolerance"],
  ["points_out_of_range", "points"],
  ["unit_not_allowed", "unit"],
  ["unit_too_long", "unit"],
  ["unit_invalid", "unit"],
  ["starter_not_allowed", "starter"],
  ["starter_too_long", "starter"],
  ["criteria_not_allowed", "criteria"],
  ["criteria_too_many", "criteria"],
  ["criteria_too_long", "criteria"],
  ["criteria_blank", "criteria"],
  ["explanation_required", "explanation"],
])

/** Ce que l'exercice importé (ContentNode) et l'entraînement d'une notion (NotionPractice) contrôlent de la même façon. */
export const QuestionRules = {
  HINT_MAX: 500,
  BLANKS: { min: 0, max: 5 },
  EXPLANATION: { min: 20, max: 2_000 },

  keyFor: (rule: string): string => RULE_KEYS.get(rule) ?? "answers",

  /** « correct » du schéma, ou « is_correct » de l'ancienne application. */
  isCorrect: (answer: Hash): boolean => (Object.hasOwn(answer, "correct") ? answer.correct : answer.is_correct) === true,

  hintFault(hint: unknown): string | null {
    if (hint == null) return null
    if (typeof hint !== "string") return "schema"
    return charLength(hint) > QuestionRules.HINT_MAX ? "too_long" : null
  },

  blankFault(blank: unknown): string | null {
    if (blank == null) return null
    if (typeof blank !== "number" || !Number.isInteger(blank)) return "schema"
    const { min, max } = QuestionRules.BLANKS
    return blank >= min && blank <= max ? null : "invalid_value"
  },

  /** Le corrigé rédigé : de 20 à 2 000 caractères. */
  explanationFault(value: unknown): Fault | null {
    const { min, max } = QuestionRules.EXPLANATION
    const length = charLength(squish(toText(value)))
    if (length === 0) return ["blank", {}]
    if (length < min) return ["too_short", { min }]
    return length > max ? ["too_long", { max }] : null
  },
}
