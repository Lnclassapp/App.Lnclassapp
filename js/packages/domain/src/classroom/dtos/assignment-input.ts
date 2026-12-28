import { Validated } from "../../identity/validation.ts"
import { strip } from "../../shared/natural-key.ts"
import { Assignable } from "../entities/assignable.ts"
import { SessionDaysInput, type WeekdaysEntry } from "./session-days-input.ts"

export type AssignmentInputFields = {
  readonly classroomPublicId?: string | null
  readonly assignableType?: string | null
  readonly assignableKey?: string | null
  readonly weekdays?: WeekdaysEntry
}

/** Ressource à assigner à une classe ; et, à la première assignation, les jours de séance (ADR-0048, 0072). */
export class AssignmentInput extends Validated {
  static readonly modelKey = "dtos/classroom/assignment_input"

  readonly classroomPublicId: string
  readonly assignableType: string
  /** public_id d'un exercice (ADR-0029). */
  readonly assignableKey: string
  /** Les jours cochés, triés ; null : la modale des jours n'a pas été montrée, ou ses valeurs sont refusées. */
  readonly weekdays: readonly number[] | null
  readonly #areWeekdaysGiven: boolean

  constructor({ classroomPublicId = null, assignableType = null, assignableKey = null, weekdays = null }: AssignmentInputFields = {}) {
    super()
    this.classroomPublicId = classroomPublicId ?? ""
    this.assignableType = assignableType ?? ""
    this.assignableKey = strip(assignableKey ?? "")
    this.#areWeekdaysGiven = weekdays !== null
    this.weekdays = weekdays === null ? null : SessionDaysInput.readWeekdays(weekdays)
  }

  protected validate(): void {
    this.requirePresence("classroom_public_id", this.classroomPublicId)
    this.requirePresence("assignable_key", this.assignableKey)
    this.requireInclusion("assignable_type", this.assignableType, Assignable.TYPES)
    // « Assigner » dans la modale exige au moins un jour.
    if (!this.#areWeekdaysGiven) return
    if (this.weekdays === null) this.errors.add("weekdays", "inclusion")
    else if (this.weekdays.length === 0) this.errors.add("weekdays", "blank")
  }
}
