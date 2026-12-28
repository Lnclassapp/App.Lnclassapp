import type { CalendarDate } from "../../shared/calendar-date.ts"
import { UNSET } from "./unset.ts"

export type SchoolHolidayAttributes = {
  readonly id?: number | null
  readonly publicId?: string | null
  readonly startsOn: CalendarDate
  readonly endsOn: CalendarDate
  readonly label: string
}

/** Période de vacances scolaires du référentiel ; id et publicId valent null avant l'enregistrement. */
export class SchoolHoliday {
  static readonly LABEL_MAX = 60

  readonly id: number
  readonly publicId: string
  readonly startsOn: CalendarDate
  readonly endsOn: CalendarDate
  readonly label: string

  constructor(attributes: SchoolHolidayAttributes) {
    this.id = attributes.id ?? UNSET
    this.publicId = attributes.publicId ?? UNSET
    this.startsOn = attributes.startsOn
    this.endsOn = attributes.endsOn
    this.label = attributes.label
  }
}
