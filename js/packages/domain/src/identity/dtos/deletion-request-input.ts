import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import { Validated } from "../validation.ts"

const YEAR_FIRST = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/
const DAY_FIRST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/

/** « 2026-09-01 » (le champ date du navigateur) ou « 01/09/2026 » ; tout le reste, y compris un 30 février, devient null. */
function parseDate(raw: string): CalendarDate | null {
  const yearFirst = raw.trim().replace(DAY_FIRST, "$4$2$3$2$1")
  const [, year, , month = "", day = ""] = YEAR_FIRST.exec(yearFirst) ?? []
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  const at = new Date(`${date}T00:00:00.000Z`)
  return !Number.isNaN(at.getTime()) && toCalendarDate(at) === date ? date : null
}

export class DeletionRequestInput extends Validated {
  static readonly modelKey = "dtos/identity/deletion_request_input"

  /** Une saisie qui n'est pas une date devient null : « blank ». */
  readonly requestedOn: CalendarDate | null

  constructor({ requestedOn = null }: { readonly requestedOn?: string | null } = {}) {
    super()
    this.requestedOn = parseDate(requestedOn ?? "")
  }

  protected validate(): void {
    this.requirePresence("requested_on", this.requestedOn)
  }
}
