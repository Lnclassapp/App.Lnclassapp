import type { CalendarDate } from "../../shared/calendar-date.ts"
import { Errors } from "../../shared/errors.ts"
import { charLength, presence, squish } from "../../shared/natural-key.ts"
import { typedDate } from "../../shared/typed-date.ts"
import { SchoolHoliday } from "../entities/school-holiday.ts"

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
    this.startsOn = typedDate(attributes.startsOn ?? "")
    this.endsOn = typedDate(attributes.endsOn ?? "")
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
