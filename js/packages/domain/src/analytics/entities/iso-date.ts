import { addDays, type CalendarDate, startOfDay, toCalendarDate, weekday } from "../../shared/calendar-date.ts"

const YEAR = String.raw`(\d{4}|\d{2})`
const SPACE = String.raw`[ \t\r\n\f\v]*`
const ZONE = String.raw`(?:z|[-+]\d{2}(?::?\d{2})?)?`
const FORMATS = [
  // Étendu : 2026-11-01, 2026-305, 2026-W49-1.
  `^${SPACE}(?:\\+?${YEAR}-(\\d{2})?(?:-(\\d{2}))?|\\+?${YEAR}-(\\d{3})|${YEAR}-w(\\d{2})-(\\d))(?:t\\d{2}:\\d{2}(?::\\d{2}(?:[.,]\\d+)?)?${ZONE})?${SPACE}$`,
  // Compact : 20261101, 2026305, 2026W491.
  `^${SPACE}(?:\\+?${YEAR}(\\d{2})(\\d{2})|\\+?${YEAR}(\\d{3})|${YEAR}w(\\d{2})(\\d))(?:t?\\d{4}(?:\\d{2}(?:[.,]\\d+)?)?${ZONE})?${SPACE}$`,
].map((source) => new RegExp(source, "i"))

const fullYear = (text: string): string => (text.length === 4 ? text : `${Number(text) >= 69 ? "19" : "20"}${text}`)

function civil(year: string, month = "01", day = "01"): CalendarDate | null {
  const text = `${year}-${month}-${day}`
  const at = startOfDay(text)
  return !Number.isNaN(at.getTime()) && toCalendarDate(at) === text ? text : null
}

function ordinal(year: string, day: number): CalendarDate | null {
  const date = addDays(`${year}-01-01`, day - 1)
  return date.startsWith(year) ? date : null
}

function commercial(year: string, week: number, day: number): CalendarDate | null {
  if (week < 1 || day < 1 || day > 7) return null
  const january4 = `${year}-01-04`
  const monday = addDays(january4, (week - 1) * 7 - ((weekday(january4) + 6) % 7))
  return addDays(monday, 3).startsWith(year) ? addDays(monday, day - 1) : null
}

/** Date.iso8601 de Ruby, pour les paramètres d'adresse ; null si ce n'est pas un texte lisible. Une date sans année n'est pas lue. */
export function parseIsoDate(value: unknown): CalendarDate | null {
  if (typeof value !== "string" || value.length > 128) return null
  const match = FORMATS.map((format) => format.exec(value)).find((found) => found !== null)
  if (!match) return null
  const [, year, month, day, ordinalYear, dayOfYear, weekYear, week, dayOfWeek] = match
  if (year) return civil(fullYear(year), month, day)
  if (ordinalYear) return ordinal(fullYear(ordinalYear), Number(dayOfYear))
  return weekYear ? commercial(fullYear(weekYear), Number(week), Number(dayOfWeek)) : null
}
