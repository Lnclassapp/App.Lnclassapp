import type { CalendarDate } from "../../shared/calendar-date.ts"
import { Validated } from "../validation.ts"

const YEAR_FIRST = /^(\d{4}|[1-9]\d{4,5})([-/.])(\d{1,2})\2(\d{1,2})$/
const DAY_FIRST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/
const TIME = /[t\s]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:z|[-+]\d{2}:?\d{2})?$/i
/** Le champ date accepte une année de 5 ou 6 chiffres : « dans le futur », jamais « absente ». CalendarDate en veut 4. */
const LAST_DAY: CalendarDate = "9999-12-31"

/** « 2026-09-01 » (le champ date du navigateur) ou « 01/09/2026 », heure ignorée ; le reste, y compris un 30 février, devient null. */
function parseDate(raw: string): CalendarDate | null {
  const yearFirst = raw.trim().replace(TIME, "").replace(DAY_FIRST, "$4$2$3$2$1")
  const [, year = "", , month = "", day = ""] = YEAR_FIRST.exec(yearFirst) ?? []
  const isLong = year.length > 4
  const date = `${isLong ? `+${year.padStart(6, "0")}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  const at = new Date(`${date}T00:00:00.000Z`)
  if (Number.isNaN(at.getTime()) || !at.toISOString().startsWith(date)) return null
  return isLong ? LAST_DAY : date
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
