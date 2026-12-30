import { readFileSync } from "node:fs"
import type { Question } from "../src/index.ts"

type Case = { name: string; question: Question; response: unknown; expected: Record<string, unknown> }
type Score = { name: string; cases: string[]; percent: number }

const PATH = new URL("../../../../test/fixtures/files/offline/grading_cases.json", import.meta.url)

/** La table de cas partagée avec Ruby et avec le correcteur JavaScript actuel. */
export const table: { questions: Case[]; scores: Score[] } = JSON.parse(readFileSync(PATH, "utf8"))

export function questionNamed(name: string): Case {
  const found = table.questions.find((entry) => entry.name === name)
  if (!found) throw new Error(`Cas inconnu : ${name}`)
  return found
}
