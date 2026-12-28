import { type Hash, isHash, toText } from "@lnclass/domain/catalog/entities/ruby-text"

// Au plus 6 questions de 6 cases, 10 propositions chacune : au-delà, la forme est forgée et ne compte pas.
const MAX_QUESTIONS = 6
const MAX_ITEMS = 10

export type PracticeResponse = { blanks: Record<string, string>; ids: string[]; order: string[]; text: string }

/**
 * La saisie d'un entraînement, connecté ou invité, ramenée à des chaînes bornées :
 * `{ "0": { blanks: { "0": "4,8" }, ids: ["2"], order: ["1", "0"], text: "…" } }`. Une réponse d'une autre forme vaut `{}`.
 */
export function practiceResponses(answers: unknown): Record<string, PracticeResponse | Record<string, never>> {
  return Object.fromEntries(entriesOf(answers).map(([key, value]) => [key, isHash(value) ? responseOf(value) : {}]))
}

const responseOf = (value: Hash): PracticeResponse => ({
  blanks: Object.fromEntries(entriesOf(value.blanks).map(([blank, given]) => [blank, toText(given)])),
  ids: listOf(value.ids),
  order: listOf(value.order),
  text: toText(value.text),
})
const entriesOf = (value: unknown): [string, unknown][] => (isHash(value) ? Object.entries(value).slice(0, MAX_QUESTIONS) : [])
const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.slice(0, MAX_ITEMS).map(toText) : [])
