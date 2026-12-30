/** Une date sans heure, « 2026-12-28 » (colonne date) : elle se compare avec < et >. Abidjan est à UTC+0 toute l'année. */
export type CalendarDate = string

const DAY_MS = 86_400_000

export const toCalendarDate = (at: Date): CalendarDate => at.toISOString().slice(0, 10)
export const startOfDay = (date: CalendarDate): Date => new Date(`${date}T00:00:00.000Z`)
export const addDays = (date: CalendarDate, days: number): CalendarDate =>
  toCalendarDate(new Date(startOfDay(date).getTime() + days * DAY_MS))
export const daysBetween = (from: CalendarDate, to: CalendarDate): number =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS)
/** 0 = dimanche … 6 = samedi, comme Date#wday en Ruby. */
export const weekday = (date: CalendarDate): number => startOfDay(date).getUTCDay()
