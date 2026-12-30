import type { CalendarDate } from "../../shared/calendar-date.ts"
import { PushMotive, type PushMotiveKey } from "./push-motive.ts"

/** La validation par l'équipe d'un motif pour un jour d'Abidjan : qui, quand, combien d'élèves. */
export class PushApproval {
  readonly id: number | null
  readonly onDate: CalendarDate
  readonly motive: PushMotiveKey
  readonly approvedById: number | null
  readonly approvedAt: Date
  readonly recipientsCount: number

  constructor(fields: {
    id?: number | null
    onDate: CalendarDate
    motive: string
    approvedById: number | null
    approvedAt: Date
    recipientsCount: number
  }) {
    const motive = PushMotive.PLANNABLE.find((key) => key === fields.motive)
    if (motive === undefined) throw new Error(`motif non validable : ${fields.motive}`)
    this.id = fields.id ?? null
    this.onDate = fields.onDate
    this.motive = motive
    this.approvedById = fields.approvedById
    this.approvedAt = fields.approvedAt
    this.recipientsCount = fields.recipientsCount
  }
}
