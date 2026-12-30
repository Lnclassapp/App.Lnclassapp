import type { CalendarDate } from "../../shared/calendar-date.ts"

const STATUSES = ["open", "done"] as const
export type FollowUpStatus = (typeof STATUSES)[number]

export type FollowUpFields = {
  publicId: string | null
  schoolId: number
  assigneeId: number
  dueOn: CalendarDate
  reason: string
  status: FollowUpStatus
  doneAt: Date | null
  doneById: number | null
  createdById: number
  interactionId: number | null
}

/** Relance d'une école, confiée à un membre, ouverte puis faite. */
export class FollowUp {
  static readonly STATUSES = STATUSES
  static readonly REASON_MAX = 200

  readonly publicId: string | null
  readonly schoolId: number
  readonly assigneeId: number
  readonly dueOn: CalendarDate
  readonly reason: string
  readonly status: FollowUpStatus
  readonly doneAt: Date | null
  readonly doneById: number | null
  readonly createdById: number
  readonly interactionId: number | null

  constructor(fields: FollowUpFields) {
    this.publicId = fields.publicId
    this.schoolId = fields.schoolId
    this.assigneeId = fields.assigneeId
    this.dueOn = fields.dueOn
    this.reason = fields.reason
    this.status = fields.status
    this.doneAt = fields.doneAt
    this.doneById = fields.doneById
    this.createdById = fields.createdById
    this.interactionId = fields.interactionId
  }

  with(changes: Partial<FollowUpFields>): FollowUp {
    return new FollowUp({ ...this, ...changes })
  }

  get isOpen(): boolean {
    return this.status === "open"
  }

  isDue(today: CalendarDate): boolean {
    return this.isOpen && this.dueOn <= today
  }
}
