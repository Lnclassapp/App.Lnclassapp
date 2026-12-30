import type { CalendarDate } from "./calendar-date.ts"

const YEAR_FIRST = /^(\d{4}|[1-9]\d{4,5})([-/.])(\d{1,2})\2(\d{1,2})$/
const DAY_FIRST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/
/** (?<!…) : une longue suite de blancs se lit une seule fois (voir strip). */
const TIME = /(?<![t\s])[t\s]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:z|[-+]\d{2}:?\d{2})?$/i

/**
 * « 2026-09-01 » (le champ date du navigateur) ou « 01/09/2026 », heure ignorée ; le reste, y compris un 30 février, vaut null.
 * CalendarDate veut une année de 4 chiffres : `beyond` est ce que vaut une année plus longue, que le champ date accepte.
 */
export function typedDate(raw: string, beyond: CalendarDate | null = null): CalendarDate | null {
  const yearFirst = raw.trim().replace(TIME, "").replace(DAY_FIRST, "$4$2$3$2$1")
  const [, year = "", , month = "", day = ""] = YEAR_FIRST.exec(yearFirst) ?? []
  const isLong = year.length > 4
  const date = `${isLong ? `+${year.padStart(6, "0")}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  const at = new Date(`${date}T00:00:00.000Z`)
  if (Number.isNaN(at.getTime()) || !at.toISOString().startsWith(date)) return null
  return isLong ? beyond : date
}
