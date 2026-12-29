// Les règles de texte de Ruby. (?<!…) : sans lui, chaque espace d'une longue suite relance la recherche de la fin du texte, et
// 100 000 espaces au milieu d'une réponse bloquent le serveur plusieurs secondes.

// [[:space:]] de Ruby, plus étroit que \s de JavaScript (qui prend aussi U+FEFF).
const SPACE = "\\t-\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000"
const EDGE_SPACES = new RegExp(`^[${SPACE}]+|(?<![${SPACE}])[${SPACE}]+$`, "gu")
const ANY_SPACES = new RegExp(`[${SPACE}]+`, "gu")
// String#strip de Ruby : espaces ASCII et nul seulement.
const STRIPPED = /^[\t-\r \0]+|(?<![\t-\r \0])[\t-\r \0]+$/g

export const toText = (value: unknown): string => String(value ?? "")
export const strip = (text: string): string => text.replace(STRIPPED, "")
export const stripEdges = (text: string): string => text.replace(EDGE_SPACES, "")
export const clean = (text: string): string => strip(text.replace(/\r\n/g, "\n"))
export const isIndex = (value: unknown): boolean => /^\d+$/.test(String(value))

/** Texte à trous : sans majuscules, accents, ligatures ni espaces en trop. Une faute de frappe reste une faute. */
export function normalize(text: unknown): string {
  return toText(text)
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[\u2019\u2018\u02bc]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(ANY_SPACES, " ")
    .replace(/^ +| +$/g, "")
}
