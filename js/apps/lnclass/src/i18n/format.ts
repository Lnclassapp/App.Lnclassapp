import { type Moment, toDate } from "./dates.ts"
import { distances } from "./generated/_distances.ts"
import { number, sentence } from "./generated/_formats.ts"
import { pluralKey } from "./plural.ts"

/** Les aides de texte et de nombre d'Action View, avec les réglages du français de rails-i18n. */
export function numberWithDelimiter(value: number | string, { delimiter = number.delimiter, separator = number.separator } = {}): string {
  const [whole = "", decimals] = String(value).split(".")
  const grouped = whole.replace(/(\d)(?=(\d\d\d)+(?!\d))/g, `$1${delimiter}`)
  return decimals === undefined ? grouped : `${grouped}${separator}${decimals}`
}

/** Rails arrondit la moitié en s'éloignant de zéro, sur l'écriture décimale du nombre : 1,005 donne 1,01, ce que `toFixed` ne fait pas. */
export function roundHalfUp(value: number, precision = 0): number {
  const [mantissa, exponent = "0"] = Math.abs(value).toString().split("e")
  const rounded = Number(`${Math.round(Number(`${mantissa}e${Number(exponent) + precision}`))}e${-precision}`)
  return value < 0 ? -rounded : rounded
}

export function numberWithPrecision(
  value: number,
  { precision = number.precision, separator = number.separator, delimiter = "", stripInsignificantZeros = false } = {},
): string {
  const fixed = roundHalfUp(value, precision).toFixed(precision)
  const stripped = stripInsignificantZeros && fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed
  return numberWithDelimiter(stripped, { delimiter, separator })
}

export function toSentence(items: readonly string[], { twoWordsConnector = sentence.two_words_connector } = {}): string {
  if (items.length <= 1) return items[0] ?? ""
  if (items.length === 2) return items.join(twoWordsConnector)
  return `${items.slice(0, -1).join(sentence.words_connector)}${sentence.last_word_connector}${items[items.length - 1]}`
}

/** Compte des caractères, comme Ruby, et l'omission est comprise dans la longueur. */
export function truncate(
  text: string,
  { length = 30, omission = "...", separator }: { length?: number; omission?: string; separator?: string } = {},
): string {
  const characters = [...text]
  if (characters.length <= length) return text
  const room = length - [...omission].length
  const kept = characters.slice(0, room).join("")
  // Le séparateur peut commencer juste après la place restante, comme `rindex(separator, room)`.
  const cut = separator === undefined ? -1 : text.lastIndexOf(separator, kept.length)
  return (cut > -1 ? text.slice(0, cut) : kept) + omission
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character)

/** `simple_format` : une ligne vide sépare deux paragraphes, un retour à la ligne devient `<br />` ; le texte est échappé. */
export function simpleFormat(text: string): string {
  // (?<!\n) : sans lui, chaque retour d'une longue suite relance la recherche, et 100 000 retours bloquent le serveur dix secondes.
  const paragraphs = escapeHtml(text)
    .replace(/\r\n?/g, "\n")
    .replace(/(?<!\n)\n+$/, "")
    .split(/\n\n+/)
  if (text.trim() === "") return "<p></p>"
  return paragraphs.map((paragraph) => `<p>${paragraph.replace(/([^\n]\n)(?=[^\n])/g, "$1<br />")}</p>`).join("\n\n")
}

type Unit = Exclude<keyof typeof distances, "half_a_minute">
const words = (unit: Unit, count: number) => {
  const forms: Record<string, string> = distances[unit]
  return (forms[pluralKey(count, forms)] ?? "").replace("%{count}", String(count))
}

/** « environ 2 heures », « 3 jours » : distance_of_time_in_words, sans le détail des secondes. */
export function distanceOfTimeInWords(from: Moment, to: Moment): string {
  const [start, end] = [toDate(from), toDate(to)].sort((a, b) => a.getTime() - b.getTime()) as [Date, Date]
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000)
  if (minutes <= 1) return minutes === 0 ? words("less_than_x_minutes", 1) : words("x_minutes", minutes)
  if (minutes < 45) return words("x_minutes", minutes)
  if (minutes < 90) return words("about_x_hours", 1)
  if (minutes < 1440) return words("about_x_hours", Math.round(minutes / 60))
  if (minutes < 2520) return words("x_days", 1)
  if (minutes < 43_200) return words("x_days", Math.round(minutes / 1440))
  if (minutes < 86_400) return words("about_x_months", Math.round(minutes / 43_200))
  if (minutes < 525_600) return words("x_months", Math.round(minutes / 43_200))
  const firstLeapCandidate = start.getUTCFullYear() + (start.getUTCMonth() >= 2 ? 1 : 0)
  const lastLeapCandidate = end.getUTCFullYear() - (end.getUTCMonth() < 2 ? 1 : 0)
  const leaps = Array.from({ length: Math.max(0, lastLeapCandidate - firstLeapCandidate + 1) }, (_, i) => firstLeapCandidate + i).filter(
    isLeap,
  )
  const adjusted = minutes - leaps.length * 1440
  const years = Math.floor(adjusted / 525_600)
  const remainder = adjusted % 525_600
  if (remainder < 131_400) return words("about_x_years", years)
  if (remainder < 394_200) return words("over_x_years", years)
  return words("almost_x_years", years + 1)
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

export const timeAgoInWords = (from: Moment, now: Moment = new Date()): string => distanceOfTimeInWords(from, now)
