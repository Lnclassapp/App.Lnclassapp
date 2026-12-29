import type { CalendarDate } from "../../shared/calendar-date.ts"
import { typedDate } from "../../shared/typed-date.ts"
import { Validated } from "../validation.ts"

/** Une année de 5 ou 6 chiffres est « dans le futur », jamais « absente ». */
const LAST_DAY: CalendarDate = "9999-12-31"

export class DeletionRequestInput extends Validated {
  static readonly modelKey = "dtos/identity/deletion_request_input"

  /** Une saisie qui n'est pas une date devient null : « blank ». */
  readonly requestedOn: CalendarDate | null

  constructor({ requestedOn = null }: { readonly requestedOn?: string | null } = {}) {
    super()
    this.requestedOn = typedDate(requestedOn ?? "", LAST_DAY)
  }

  protected validate(): void {
    this.requirePresence("requested_on", this.requestedOn)
  }
}
