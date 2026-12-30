import { Decimal } from "../decimal.ts"
import type { Question } from "../question.ts"
import { lengthOf, strip, stripEdgeSpaces } from "../text.ts"
import { Blanks } from "./blanks.ts"
import { type AnswerParts, listOf, type PickedId, type QuestionKind } from "./question-kind.ts"

const NUMBER = /^-?\d+(?:\.\d+)?$/
// Espace, insécable et fine insécable entre deux chiffres : séparateurs des milliers (« 1 000 »).
const THOUSANDS = /(\d)[ \u00a0\u202f](?=\d)/g
// Borne de la colonne questions.numeric_tolerance, decimal(12, 4).
const TOLERANCE_MAX = 99999999.9999
const TOLERANCE_SCALE = 4
// ADR-0115 : sans chiffre, signe ni séparateur décimal, l'unité ne peut pas manger un chiffre de la réponse.
const UNIT_MAX = 10
const UNIT_FORBIDDEN = /[\d,.+\-\u2212]/

export const Numeric = {
  AUTO_GRADED: true,
  INPUT: "response_text",
  INVALID: { response_text: ["not_a_number"] },
  TOLERANCE_MAX,
  TOLERANCE_SCALE,
  UNIT_MAX,
  UNIT_FORBIDDEN,

  /**
   * « 3,5 », « 3.5 », « −2 » (moins Unicode), « 1 000 » ; toute autre saisie → null. Le point et la virgule sont toujours le
   * séparateur décimal : « 1.000 » vaut 1 (ADR-0091 §4.3).
   */
  parse(text: PickedId | undefined): Decimal | null {
    const normalized = stripEdgeSpaces(String(text ?? ""))
      .replace(/\u2212/g, "-")
      .replace(THOUSANDS, "$1")
      .replace(/,/g, ".")
    return NUMBER.test(normalized) ? Decimal.parse(normalized) : null
  },

  /** La réponse sans l'unité de la question, si elle finit par elle. Comparaison de texte, jamais de motif. */
  withoutUnit(text: PickedId | undefined, unit: string | null): string {
    const raw = String(text ?? "")
    const given = stripEdgeSpaces(raw)
    const wanted = strip(unit ?? "")
    // Une unité refusée à la structure (« 0 », « , ») ne retire rien : elle ne mange jamais un chiffre de la réponse.
    if (wanted === "" || UNIT_FORBIDDEN.test(wanted) || !given.endsWith(wanted)) return raw

    return given.slice(0, given.length - wanted.length)
  },

  /** Le nombre que dit la réponse de l'élève, unité de la question retirée. */
  read: (question: Pick<Question, "unit">, text: PickedId | undefined): Decimal | null =>
    Numeric.parse(Numeric.withoutUnit(text, question.unit)),

  /** Une valeur attendue par case ; l'unité et la marge valent pour toutes les cases. */
  structureErrors({ answers, numericTolerance, content, unit }): string[] {
    const cases = Blanks.cases(answers)
    const errors = [...Numeric.unitErrors(unit), ...Blanks.layoutErrors(content, cases), ...Numeric.valueErrors(cases)]
    if (numericTolerance !== null && numericTolerance < 0) errors.push("negative_tolerance")
    if (numericTolerance !== null && !Numeric.isToleranceInRange(numericTolerance)) errors.push("tolerance_out_of_range")
    return errors
  },

  valueErrors(cases: readonly (readonly AnswerParts[])[]): string[] {
    const errors = cases
      .filter((accepted) => accepted.length !== 1)
      .map((accepted) => (cases.length > 1 && accepted.length === 0 ? "blank_without_answer" : "numeric_needs_one_value"))
    if (errors.length === 0 && cases.some(([value]) => Numeric.parse(value?.content) === null)) return ["numeric_value_unreadable"]
    return [...new Set(errors)]
  },

  unitErrors(unit: string | null): string[] {
    const wanted = strip(unit ?? "")
    const errors: string[] = []
    if (lengthOf(wanted) > UNIT_MAX) errors.push("unit_too_long")
    if (UNIT_FORBIDDEN.test(wanted)) errors.push("unit_invalid")
    return errors
  },

  /** Fini, au plus 99 999 999,9999, et sans plus de quatre décimales : ce que la colonne garde sans l'arrondir. */
  isToleranceInRange(tolerance: number): boolean {
    const exact = Decimal.from(tolerance)
    return exact !== null && tolerance <= TOLERANCE_MAX && exact.scale <= TOLERANCE_SCALE
  },

  /**
   * Une saisie illisible n'est pas une mauvaise réponse : l'élève voit une erreur de saisie (422). Plusieurs cases : un texte
   * par case, une case vide admise (elle est fausse).
   */
  isWellFormed(question, response): boolean {
    if (question.blanks === 1 && (response === null || typeof response === "string")) return Numeric.read(question, response) !== null

    const texts = typeof response === "string" ? null : response
    if (texts === null || texts.length !== question.blanks) return false
    return texts.every((text) => typeof text === "string" && (stripEdgeSpaces(text) === "" || Numeric.read(question, text) !== null))
  },

  blankResults(question, response): boolean[] {
    const texts = listOf(response)
    return Blanks.cases(question.answers).map(([accepted], index) => {
      const value = Numeric.read(question, texts[index])
      const wanted = Numeric.parse(accepted?.content)
      return value !== null && wanted !== null && value.isCloseTo(wanted, question.numericTolerance ?? 0)
    })
  },

  isCorrect: (question, response): boolean => Numeric.blankResults(question, response).every(Boolean),
} as const satisfies QuestionKind & Record<string, unknown>
