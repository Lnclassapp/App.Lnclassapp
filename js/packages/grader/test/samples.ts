// Questions et réponses tirées au sort pour comparer deux correcteurs : justes, presque justes, fausses, et n'importe quoi.
import type { Question } from "../src/index.ts"
import type { Random } from "./random.ts"

const TYPES: Record<string, readonly string[]> = {
  choice: ["true_false", "single_choice", "multiple_correct_2", "multiple_correct_3"],
  ordering: ["ordering"],
  matching: ["matching"],
  select: ["select"],
  fill_blank: ["fill_blank"],
  numeric: ["numeric"],
  written: ["written"],
  notebook: ["notebook"],
}
export const KINDS = Object.keys(TYPES)

const WORDS = [
  "Abidjan",
  "l’élève",
  "cœur",
  "Où ça ?",
  "ÉCOLE",
  "vis-à-vis",
  "un  deux",
  "ex æquo",
  "İstanbul",
  "ẞ",
  "ΟΔΟΣ",
  "شَمس",
  "0",
  "",
]
const NUMBERS = [
  "3,5",
  "3.5",
  "3,50",
  "−2",
  "-2",
  "1 000",
  "1\u00a0000",
  "1\u202f000",
  "1.000",
  "0,1",
  "12345678901234567890",
  "1 0 0",
  "+4",
  "4e2",
  ".",
]
const EDGES = ["", " ", "\t", "\n", "\r\n", "\u00a0", "\u202f", "\u2028", "\ufeff", "\0", "\u180e"]
const UNITS = [null, "", "cm", " cm ", "m²", "%", "°C", "0", ",", "km/h", "\u00a0cm"]
const JUNK: readonly unknown[] = [null, undefined, true, 12, -1, "", "a", "٣", "1.0", " 1", [], [[]], {}, { a: 1 }, 1e21, "\ud800"]

const twist = (random: Random, text: string): string => {
  const at = random.below(text.length + 1)
  return random.pick([
    text,
    text.toUpperCase(),
    text.normalize("NFD"),
    text.replace("-", "–").replace("'", "ʼ"),
    text.slice(0, at) + random.pick(EDGES) + text.slice(at),
    text.slice(1),
    `${text}\u0301`,
    "x".repeat(199 + random.below(4)),
  ])
}
const framed = (random: Random, text: string): string => random.pick(EDGES) + text + random.pick(EDGES)

export function sampleQuestion(random: Random, kind: string): Question {
  const count = 1 + random.below(6)
  const blanks = ["select", "fill_blank", "numeric"].includes(kind) && random.chance(0.6) ? 1 + random.below(6) : 1
  const content = (): string => (kind === "numeric" ? random.pick(NUMBERS) : random.pick(WORDS))
  const answers = Array.from({ length: Math.max(count, blanks) }, (_, rank) => ({
    position: random.chance(0.9) ? rank + 1 : random.below(9),
    content: content(),
    match_content: null,
    correct: random.chance(0.4),
    blank: random.chance(0.05) ? null : rank < blanks ? rank : random.below(blanks),
  }))
  const display = answers.map((_, rank) => rank).sort(() => random.below(3) - 1)
  if (random.chance(0.03)) display.pop()
  if (random.chance(0.03)) display.push(display.length)
  return {
    id: 1 + random.below(99),
    question_type: random.pick(TYPES[kind] ?? [kind]),
    kind,
    points: random.pick(["1.0", "0.5", "2.5", "20.0", 3, "0"]),
    unit: random.pick(UNITS),
    numeric_tolerance: random.pick([null, "0.0", "0.5", "0.0001", "10"]),
    answers,
    ...(random.chance(0.97) ? { display } : {}),
  }
}

/** Ce qu'un élève peut envoyer : la forme est bonne, le contenu souvent faux. */
export function sampleResponse(random: Random, question: Question): unknown {
  const texts = question.answers.map((answer) => answer.content)
  const text = (): string => {
    const unit = random.chance(0.5) ? random.pick([question.unit ?? "", (question.unit ?? "").trim()]) : ""
    return framed(random, twist(random, random.pick(texts)) + unit)
  }
  const order = question.answers.map((_, rank) => rank).sort(() => random.below(3) - 1)
  const indices = random.chance(0.4) ? order : order.slice(0, 1 + random.below(3))
  const blanks = Math.max(...question.answers.map((answer) => answer.blank ?? 0)) + 1
  const entry = (): string => (random.chance(0.1) ? "" : question.kind === "select" ? String(random.below(order.length)) : text())
  const entries = Array.from({ length: random.chance(0.8) ? blanks : random.below(8) }, (_, index) => [String(index), entry()])
  if (["choice", "ordering", "matching"].includes(question.kind)) return { display_order: indices.map(String) }
  if (question.kind === "select" && blanks === 1) return { display_order: [String(random.below(order.length + 1))] }
  if (blanks > 1) return { blanks: Object.fromEntries(entries) }
  return { response_text: text() }
}

/** Ce qu'un élève n'enverra jamais : types faux, champs mélangés, listes trop longues. */
export function malformedResponse(random: Random, question: Question): unknown {
  const junk = (): unknown => random.pick(JUNK)
  const list = (): unknown[] => Array.from({ length: random.below(8) }, () => (random.chance(0.6) ? String(random.below(7)) : junk()))
  const some = <T>(value: T): T | undefined => (random.chance(0.5) ? value : undefined)
  const fields = {
    display_order: some(random.pick([junk(), list()])),
    response_text: some(random.pick([junk(), twist(random, random.pick(WORDS))])),
    blanks: some(
      random.pick([junk(), list(), Object.fromEntries(list().map((value, index) => [random.pick([index, "x", "9", "01"]), value]))]),
    ),
  }
  return random.pick([junk(), list(), fields, fields, fields, { ...(sampleResponse(random, question) as object), ...fields }])
}
