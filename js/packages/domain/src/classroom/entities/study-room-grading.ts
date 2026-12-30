import { FillBlank } from "../../assessment/entities/question-kinds/fill-blank.ts"
import { Numeric } from "../../assessment/entities/question-kinds/numeric.ts"
import { isBlank, strip } from "../../shared/natural-key.ts"

/** Une question figée, ou sa correction, telle qu'écrite en base : jsonb, clés de Rails (`blank_options`…). */
export type StudyRoomData = Readonly<Record<string, unknown>>
export type StudyRoomVerdict = "correct" | "wrong" | "blank"

/** Corrige une réponse sur le sujet figé d'une séance tirée d'un cours (ADR-0153) ; une réponse rédigée n'a pas de verdict. */
export const StudyRoomGrading = {
  /** null quand la question ne se corrige pas seule : réponse rédigée, ou correction absente ou incomplète. */
  verdict(question: StudyRoomData, correction: StudyRoomData, answer: unknown): StudyRoomVerdict | null {
    if (!StudyRoomGrading.isGradable(question, correction)) return null
    if (isEmpty(answer)) return "blank"

    return isCorrect(question, correction, answer) ? "correct" : "wrong"
  },

  /** La bonne réponse en texte, ou null quand la correction n'en donne pas (réponse rédigée sans critère). */
  expected(question: StudyRoomData, correction: StudyRoomData): string | null {
    const texts = new Map([...list(question.options), ...list(question.choices)].map(record).map(({ id, text }) => [id, text]))
    const textOf = (id: unknown): string => toText(texts.has(id) ? texts.get(id) : id)
    switch (question.input) {
      case "choice_one":
      case "choice_many":
        return list(correction.correct).map(textOf).join(" · ")
      case "blanks_text":
        return expectedText(question, correction)
      case "blanks_select":
        return selectedTexts(question, correction)
      case "order":
        return list(correction.order).map(textOf).join(" → ")
      case "match":
        return Object.entries(record(correction.pairs))
          .map(([left, right]) => `${textOf(left)} → ${textOf(right)}`)
          .join(" · ")
      default: {
        const criteria = toText(correction.criteria)
        return isBlank(criteria) ? null : criteria
      }
    }
  },

  /** Faux pour une réponse rédigée ou une correction à laquelle il manque de quoi juger ; un genre inconnu reste « corrigeable » et lève au verdict. */
  isGradable(question: StudyRoomData, correction: StudyRoomData): boolean {
    switch (question.input) {
      case "long_text":
        return false
      case "choice_one":
      case "choice_many":
      case "blanks_select":
        return isFilled(correction.correct)
      case "order":
        return isFilled(correction.order)
      case "match":
        return Object.keys(record(correction.pairs)).length > 0
      case "blanks_text":
        if (question.type === "numeric") return isFilled(correction.values)
        return list(correction.accepted).length > 0 && list(correction.accepted).every(isFilled)
      default:
        return true
    }
  },
}

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const isRecord = (value: unknown): value is StudyRoomData => typeof value === "object" && value !== null && !Array.isArray(value)
const record = (value: unknown): StudyRoomData => (isRecord(value) ? value : {})
const toText = (value: unknown): string => String(value ?? "")
const isFilled = (value: unknown): boolean =>
  list(value).length > 0 && list(value).every((item) => Array.isArray(item) || !isBlank(strip(toText(item))))

function isEmpty(answer: unknown): boolean {
  const parts = Array.isArray(answer) ? answer : isRecord(answer) ? Object.values(answer) : [answer]
  return parts.every((part) => strip(toText(part)) === "")
}

function isCorrect(question: StudyRoomData, correction: StudyRoomData, answer: unknown): boolean {
  switch (question.input) {
    case "choice_one":
      return typeof answer === "string" && isSame(list(correction.correct), [answer])
    case "choice_many":
      return Array.isArray(answer) && isSame(answer.toSorted(), list(correction.correct).toSorted())
    case "blanks_text":
      return Array.isArray(answer) && areBlanksCorrect(question, correction, answer)
    case "blanks_select":
      return Array.isArray(answer) && isSame(answer, list(correction.correct))
    case "order":
      return isRecord(answer) && list(correction.order).every((id, index) => answer[toText(id)] === String(index + 1))
    case "match": {
      const pairs = Object.entries(record(correction.pairs))
      return isRecord(answer) && Object.keys(answer).length === pairs.length && pairs.every(([left, right]) => answer[left] === right)
    }
    default:
      throw new Error(`unknown question input: ${toText(question.input)}`)
  }
}

const isSame = (given: readonly unknown[], wanted: readonly unknown[]): boolean =>
  given.length === wanted.length && given.every((item, index) => item === wanted[index])

function areBlanksCorrect(question: StudyRoomData, correction: StudyRoomData, answer: readonly unknown[]): boolean {
  if (question.type === "numeric") {
    const tolerance = Number.parseFloat(toText(correction.tolerance)) || 0
    return list(correction.values).every((value, index) => isNumberClose(question, value, answer[index], tolerance))
  }
  return list(correction.accepted).every((accepted, index) =>
    list(accepted).some((text) => FillBlank.normalize(toText(text)) === FillBlank.normalize(toText(answer[index]))),
  )
}

function isNumberClose(question: StudyRoomData, expected: unknown, given: unknown, tolerance: number): boolean {
  const wanted = Numeric.parse(toText(expected))
  const read = Numeric.parse(Numeric.withoutUnit(toText(given), toText(question.unit)))
  return wanted !== null && read?.isCloseTo(wanted, tolerance) === true
}

function expectedText(question: StudyRoomData, correction: StudyRoomData): string {
  if (question.type !== "numeric") {
    return list(correction.accepted)
      .map((accepted) => list(accepted).map(toText).join(" / "))
      .join(" · ")
  }
  const unit = toText(question.unit)
  return list(correction.values)
    .map((value) => (isBlank(unit) ? toText(value) : `${toText(value)} ${unit}`))
    .join(" · ")
}

const selectedTexts = (question: StudyRoomData, correction: StudyRoomData): string =>
  list(correction.correct)
    .flatMap((id, index) =>
      list(list(question.blank_options)[index])
        .map(record)
        .filter((option) => option.id === id)
        .slice(0, 1),
    )
    .map(({ text }) => toText(text))
    .join(" · ")
