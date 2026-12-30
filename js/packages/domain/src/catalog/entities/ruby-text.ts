/** Les règles de Ruby et d'ActiveSupport sur un texte ou une valeur de JSON : elles ne sont pas celles de JavaScript. */

export { charLength, isBlank, parameterize, presence, squish, strip } from "../../shared/natural-key.ts"

export type Hash = Readonly<Record<string, unknown>>

/** text[0, count] de Ruby. */
export const firstChars = (text: string, count: number): string => (text.length <= count ? text : [...text].slice(0, count).join(""))

/** to_s d'une valeur de JSON : nil vaut "", une liste ou un objet n'est jamais vide. */
export const toText = (value: unknown): string => {
  if (value == null) return ""
  return typeof value === "object" ? JSON.stringify(value) : String(value)
}

/** Array(value) de Ruby. */
export const toArray = (value: unknown): readonly unknown[] => {
  if (value == null) return []
  if (Array.isArray(value)) return value
  return isHash(value) ? Object.entries(value) : [value]
}

export const isHash = (value: unknown): value is Hash => typeof value === "object" && value !== null && !Array.isArray(value)

/** Integer(text, 10, exception: false) : signe, espaces des bords et « 1_000 » admis. */
export const parseInteger = (text: string): number | null =>
  /^[\t-\r ]*[+-]?\d+(?:_\d+)*[\t-\r ]*$/.test(text) ? Number(text.replaceAll("_", "")) : null
