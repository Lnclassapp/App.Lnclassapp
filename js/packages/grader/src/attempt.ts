// Ce que dit la réponse postée à une question. Elle peut être n'importe quoi : on la lit comme le serveur.
import { clean, isIndex, strip } from "./text.ts"

const BLANKS_MAX = 6

export type Attempt = {
  /** Indices d'affichage ; -1 : illisible, pour que la liste entière soit refusée. */
  order: number[]
  text: string | null
  blanks: string[]
  unreadable: boolean
  /** Question laissée vide. */
  empty: boolean
}

const listOf = (value: unknown): unknown[] => (value == null ? [] : Array.isArray(value) ? value : [value])
const isBlank = (value: unknown): boolean => strip(String(value)) === ""

export function readAttempt(raw: unknown): Attempt {
  const fields: Record<string, unknown> = typeof raw === "object" && raw !== null ? { ...raw } : {}
  const posted = listOf(fields.display_order)
  const order = posted.map((value) => (isIndex(value) ? Number.parseInt(String(value), 10) : -1))
  const text = fields.response_text == null ? null : clean(String(fields.response_text))
  const { blanks, unreadable } = readBlanks(fields.blanks)
  return { order, text, blanks, unreadable, empty: posted.every(isBlank) && (text ?? "") === "" && blanks.every(isBlank) }
}

function readBlanks(raw: unknown): { blanks: string[]; unreadable: boolean } {
  if (raw == null) return { blanks: [], unreadable: false }

  const pairs = Object.entries(raw)
  const blanks: string[] = []
  for (const [key, value] of pairs) {
    if (pairs.length > BLANKS_MAX || !isIndex(key) || Number(key) >= BLANKS_MAX || typeof value !== "string")
      return { blanks: [], unreadable: true }
    blanks[Number(key)] = clean(value)
  }
  return { blanks: Array.from(blanks, (entry) => entry ?? ""), unreadable: false }
}
