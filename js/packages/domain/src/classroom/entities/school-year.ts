import type { CalendarDate } from "../../shared/calendar-date.ts"

const START_MONTH = 9
const FORMAT = /^(\d{4})-(\d{4})$/

/** Année scolaire ivoirienne (septembre → août) d'une date (ADR-0041). */
export const SchoolYear = {
  START_MONTH,
  FORMAT,

  current(date: CalendarDate): string {
    const [year = 0, month = 0] = date.split("-").map(Number)
    const first = month >= START_MONTH ? year : year - 1
    return `${first}-${first + 1}`
  },

  /** « AAAA-AAAA », la seconde année suivant la première, comme le CHECK de la table. */
  isValid(value: string | null | undefined): value is string {
    const match = FORMAT.exec(value ?? "")
    return match !== null && Number(match[2]) === Number(match[1]) + 1
  },
}
