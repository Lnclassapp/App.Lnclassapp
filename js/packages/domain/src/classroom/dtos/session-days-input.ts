import { Validated } from "../../identity/validation.ts"
import { strip } from "../../shared/natural-key.ts"
import { SessionDays } from "../entities/session-days.ts"

/** Les cases « Lun. » à « Ven. » (…[weekdays][]), champ caché vide compris. */
export type WeekdaysEntry = string | readonly string[] | null

export type SessionDaysFields = { readonly classroomPublicId?: string | null; readonly weekdays?: WeekdaysEntry }

/** Jours de séance cochés par l'enseignant pour une classe (1 = lundi … 5 = vendredi) ; au moins un (audit B-012). */
export class SessionDaysInput extends Validated {
  static readonly modelKey = "dtos/classroom/session_days_input"

  readonly classroomPublicId: string
  /** [] seulement avant validation : une liste vide est refusée (blank). */
  readonly weekdays: readonly number[]
  readonly #areWeekdaysReadable: boolean

  constructor({ classroomPublicId = null, weekdays = null }: SessionDaysFields = {}) {
    super()
    this.classroomPublicId = classroomPublicId ?? ""
    const days = SessionDaysInput.readWeekdays(weekdays)
    this.weekdays = days ?? []
    this.#areWeekdaysReadable = days !== null
  }

  /** Les jours triés et dédoublonnés ; null si une valeur n'est pas un jour de 1 à 5. Partagé avec AssignmentInput. */
  static readWeekdays(value: WeekdaysEntry): readonly number[] | null {
    const entries = value === null ? [] : typeof value === "string" ? [value] : value
    const days = entries
      .map(strip)
      .filter((day) => day !== "")
      .map(readInteger)
    return days.every((day) => SessionDays.WEEKDAYS.includes(day)) ? [...new Set(days)].sort((a, b) => a - b) : null
  }

  protected validate(): void {
    this.requirePresence("classroom_public_id", this.classroomPublicId)
    if (!this.#areWeekdaysReadable) this.errors.add("weekdays", "inclusion")
    else if (this.weekdays.length === 0) this.errors.add("weekdays", "blank")
  }
}

/** Integer(texte, 10) de Ruby : « 04 » et « +4 » se lisent, « 1.5 » et « 0x1 » non (NaN). */
const readInteger = (text: string): number => (/^[+-]?(?:0d)?\d+(?:_\d+)*$/i.test(text) ? Number(text.replace(/0d|_/gi, "")) : Number.NaN)
