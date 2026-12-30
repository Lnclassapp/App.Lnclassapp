import { l, type Moment, toDate } from "#i18n/index.ts"

/** « 16 octobre 2026 », « 1er octobre 2026 ». */
export function longDay(moment: Moment): string {
  const date = toDate(moment)
  return date.getUTCDate() === 1 ? `1er ${l(date, "%B %Y")}` : l(date.toISOString().slice(0, 10), "long")
}
