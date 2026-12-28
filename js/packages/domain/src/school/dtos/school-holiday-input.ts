import type { CalendarDate } from "../../shared/calendar-date.ts"
import { Errors } from "../../shared/errors.ts"
import { charLength, presence, squish } from "../entities/ruby-text.ts"
import { SchoolHoliday } from "../entities/school-holiday.ts"

/** « 2026-12-28 » du sélecteur ; « 28/12/2026 » d'un navigateur sans sélecteur, que Rails lit aussi. */
const YEAR_FIRST = /^\s*(?<year>\d{4})([-/.])(?<month>\d{1,2})\2(?<day>\d{1,2})\s*$/
const DAY_FIRST = /^\s*(?<day>\d{1,2})([-/.])(?<month>\d{1,2})\2(?<year>\d{4})\s*$/

/** Une date qui n'existe pas (31 février) vaut null. */
function toDate(text: string): CalendarDate | null {
  const { year, month, day } = (YEAR_FIRST.exec(text) ?? DAY_FIRST.exec(text))?.groups ?? {}
  const date = [year, month, day].map((part) => part?.padStart(2, "0")).join("-")
  const parsed = new Date(`${date}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null
}

/** Période de vacances scolaires, saisie par l'équipe. */
export class SchoolHolidayInput {
  static readonly modelKey = "dtos/school/school_holiday_input"

  readonly startsOn: CalendarDate | null
  readonly endsOn: CalendarDate | null
  /** Un libellé fait d'espaces n'est pas un libellé : il vaut null. */
  readonly label: string | null
  readonly errors = new Errors()

  constructor(
    attributes: { startsOn?: string | null | undefined; endsOn?: string | null | undefined; label?: string | null | undefined } = {},
  ) {
    this.startsOn = toDate(attributes.startsOn ?? "")
    this.endsOn = toDate(attributes.endsOn ?? "")
    this.label = presence(squish(attributes.label ?? ""))
    if (!this.startsOn) this.errors.add("starts_on", "blank")
    if (!this.endsOn) this.errors.add("ends_on", "blank")
    if (!this.label) this.errors.add("label", "blank")
    else if (charLength(this.label) > SchoolHoliday.LABEL_MAX) {
      this.errors.add("label", { code: "too_long", count: SchoolHoliday.LABEL_MAX })
    }
    if (this.startsOn && this.endsOn && this.endsOn < this.startsOn) this.errors.add("ends_on", "before_start")
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
