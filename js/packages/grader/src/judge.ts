// Le verdict de chaque case, ou null si la réponse est mal formée. Mêmes règles que les QuestionKinds de Ruby.
import type { Attempt } from "./attempt.ts"
import { decimal, parseNumber, readNumber, withinTolerance } from "./numbers.ts"
import { isIndex, normalize, strip, stripEdges } from "./text.ts"
import type { Answer, Question } from "./types.ts"

type Ranked = Answer & { rank: number }

const SHORT_MAX = 200
const EXPECTED = new Map([
  ["true_false", 1],
  ["single_choice", 1],
  ["multiple_correct_2", 2],
  ["multiple_correct_3", 3],
])

export const blanksOf = (question: Question): number => Math.max(0, ...question.answers.map((answer) => answer.blank ?? 0)) + 1
export const isMultiBlank = (question: Question): boolean =>
  blanksOf(question) > 1 && ["numeric", "fill_blank", "select"].includes(question.kind)

const ranked = (question: Question): Ranked[] => question.answers.map((answer, rank) => ({ ...answer, rank }))
const casesOf = (question: Question): Ranked[][] =>
  Array.from({ length: blanksOf(question) }, (_, blank) => ranked(question).filter((answer) => (answer.blank ?? 0) === blank))

export function judge(question: Question, attempt: Attempt): boolean[] | null {
  if (attempt.unreadable) return null

  const display = question.display ?? []
  switch (question.kind) {
    case "choice":
      return judgeChoice(question, choose(display, attempt.order))
    case "ordering":
    case "matching":
      return judgeOrder(question, arrange(display, attempt.order))
    case "select":
      return isMultiBlank(question) ? judgeSelectCases(question, attempt, display) : judgeSelect(question, choose(display, attempt.order))
    case "fill_blank":
    case "numeric":
      return isMultiBlank(question) ? judgeTexts(question, attempt) : judgeText(question, attempt.text ?? "")
    default:
      return null
  }
}

/** Les rangs cochés ; [] si un indice est hors bornes ou répété. */
function choose(display: readonly number[], order: readonly number[]): number[] {
  const ranks = order.map((index) => display[index]).filter((rank) => rank !== undefined)
  return ranks.length === order.length && new Set(order).size === order.length ? ranks : []
}

/** Un ordre complet : chaque indice d'affichage une fois, sinon []. */
const arrange = (display: readonly number[], order: readonly number[]): number[] =>
  order.length === display.length ? choose(display, order) : []

const same = (left: readonly number[], right: readonly number[]): boolean =>
  left.length === right.length && left.every((rank, index) => rank === right[index])
const sorted = (ranks: readonly number[]): number[] => [...ranks].sort((a, b) => a - b)
const ranksOf = (answers: readonly Ranked[]): number[] => answers.map((answer) => answer.rank)
const correctRanks = (question: Question): number[] => ranksOf(ranked(question).filter((answer) => answer.correct))
const solutionRanks = (question: Question): number[] => ranksOf(ranked(question).sort((a, b) => a.position - b.position))

function judgeChoice(question: Question, ranks: number[]): boolean[] | null {
  if (ranks.length !== EXPECTED.get(question.question_type)) return null

  return [same(sorted(ranks), correctRanks(question))]
}

function judgeSelect(question: Question, ranks: number[]): boolean[] | null {
  return ranks.length === 1 ? [same(ranks, correctRanks(question))] : null
}

function judgeOrder(question: Question, ranks: number[]): boolean[] | null {
  if (ranks.length === 0 || ranks.length !== question.answers.length) return null

  return [same(ranks, solutionRanks(question))]
}

const padded = (blanks: readonly string[], count: number): string[] => [
  ...blanks,
  ...Array<string>(Math.max(count - blanks.length, 0)).fill(""),
]

/** Une liste par case : une case vide est fausse ; un indice illisible ou une proposition d'une autre case refuse tout. */
function judgeSelectCases(question: Question, attempt: Attempt, display: readonly number[]): boolean[] | null {
  const cases = casesOf(question)
  const posted = padded(attempt.blanks, cases.length)
  if (posted.length !== cases.length) return null

  const results: boolean[] = []
  for (const [index, options] of cases.entries()) {
    const entry = posted[index] ?? ""
    if (strip(entry) === "") {
      results.push(false)
      continue
    }
    const chosen = isIndex(entry) ? options.find((option) => option.rank === display[Number(entry)]) : undefined
    if (!chosen) return null
    results.push(options.find((option) => option.correct) === chosen)
  }
  return results
}

function judgeText(question: Question, text: string): boolean[] | null {
  if (text.length > SHORT_MAX) return null
  if (question.kind === "fill_blank" ? normalize(text) === "" : readNumber(text, question.unit) === null) return null

  return resultsOf(question, [text])
}

/** Un texte par case ; une case vide est admise, et fausse. */
function judgeTexts(question: Question, attempt: Attempt): boolean[] | null {
  const cases = blanksOf(question)
  const texts = padded(attempt.blanks, cases)
  if (texts.length !== cases || texts.some((text) => text.length > SHORT_MAX)) return null
  if (question.kind === "numeric" && texts.some((text) => stripEdges(text) !== "" && readNumber(text, question.unit) === null)) return null

  return resultsOf(question, texts)
}

function resultsOf(question: Question, texts: readonly string[]): boolean[] {
  const right = question.kind === "numeric" ? rightNumber : rightText
  return casesOf(question).map((accepted, index) => right(question, accepted, texts[index] ?? ""))
}

function rightText(_question: Question, accepted: readonly Ranked[], text: string): boolean {
  const given = normalize(text)
  return given !== "" && accepted.some((answer) => normalize(answer.content) === given)
}

function rightNumber(question: Question, accepted: readonly Ranked[], text: string): boolean {
  const value = readNumber(text, question.unit)
  const wanted = parseNumber(accepted[0]?.content)
  if (value === null || wanted === null) return false

  const tolerance = decimal(question.numeric_tolerance ?? "0")
  if (tolerance === null) throw new TypeError(`Marge illisible : question ${question.id}`)
  return withinTolerance(value, wanted, tolerance)
}
