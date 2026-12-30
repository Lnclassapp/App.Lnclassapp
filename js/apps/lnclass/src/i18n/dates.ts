import { date, timeFormats } from "./generated/_dates.ts"

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
type DateFormat = keyof typeof date.formats | keyof typeof timeFormats
export type Moment = Date | string

/** Rails est réglé sur Africa/Abidjan, qui est l'heure UTC toute l'année : une date se lit donc en UTC, au serveur comme au téléphone. */
export function toDate(value: Moment): Date {
  const parsed = typeof value === "string" ? new Date(DATE_ONLY.test(value) ? `${value}T00:00:00Z` : value) : value
  if (Number.isNaN(parsed.getTime())) throw new Error(`Date illisible : ${String(value)}`)
  return parsed
}

/** Le `l` de Rails : un texte « 2026-12-28 » suit les formats de date, un moment ceux de l'heure ; `format` est un nom ou un motif « %-d %b ». */
export function l(value: Moment, format: DateFormat | (string & {}) = "default"): string {
  const formats: Record<string, string> = typeof value === "string" && DATE_ONLY.test(value) ? date.formats : timeFormats
  const pattern = format.includes("%") ? format : formats[format]
  if (pattern === undefined) throw new Error(`i18n : format de date « ${format} » absent`)
  return strftime(toDate(value), pattern)
}

const pad = (value: number, width = 2, fill = "0") => String(value).padStart(width, fill)
const pick = (names: readonly (string | null)[], index: number) => names[index] ?? ""

function directive(at: Date, letter: string): [number, number, string?] | string | null {
  const hour12 = at.getUTCHours() % 12 || 12
  switch (letter) {
    case "d":
      return [at.getUTCDate(), 2]
    case "e":
      return [at.getUTCDate(), 2, " "]
    case "m":
      return [at.getUTCMonth() + 1, 2]
    case "Y":
      return [at.getUTCFullYear(), 4]
    case "y":
      return [at.getUTCFullYear() % 100, 2]
    case "H":
      return [at.getUTCHours(), 2]
    case "k":
      return [at.getUTCHours(), 2, " "]
    case "I":
      return [hour12, 2]
    case "l":
      return [hour12, 2, " "]
    case "M":
      return [at.getUTCMinutes(), 2]
    case "S":
      return [at.getUTCSeconds(), 2]
    case "a":
      return pick(date.abbr_day_names, at.getUTCDay())
    case "A":
      return pick(date.day_names, at.getUTCDay())
    case "b":
      return pick(date.abbr_month_names, at.getUTCMonth() + 1)
    case "B":
      return pick(date.month_names, at.getUTCMonth() + 1)
    case "F":
      return strftime(at, "%Y-%m-%d")
    case "T":
      return strftime(at, "%H:%M:%S")
    case "%":
      return "%"
    default:
      return null
  }
}

export function strftime(at: Date, pattern: string): string {
  return pattern.replace(/%(-?)([a-zA-Z%])/g, (match, flag: string, letter: string) => {
    const value = directive(at, letter)
    if (value === null) return match
    return typeof value === "string" ? value : flag ? String(value[0]) : pad(...value)
  })
}
