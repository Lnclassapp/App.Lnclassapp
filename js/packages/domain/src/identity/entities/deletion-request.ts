import { addDays, type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"

export type DeletionRequestStage = "late" | "soon" | "on_time"
export type DeletionRequestFields = {
  readonly id: number
  readonly userId: number
  readonly requestedOn: CalendarDate
  readonly status: string
}

export class DeletionRequest {
  static readonly PENDING = "pending"
  static readonly PROCESSED = "processed"
  static readonly CANCELLED = "cancelled"
  /** Échéance = réception + 30 jours ; ambre quand il en reste 5 ou moins (à partir du 25e jour), en retard au-delà. */
  static readonly DELAY_DAYS = 30
  static readonly WARNING_DAYS = 5

  readonly id: number
  readonly userId: number
  readonly requestedOn: CalendarDate
  readonly status: string

  constructor({ id, userId, requestedOn, status }: DeletionRequestFields) {
    this.id = id
    this.userId = userId
    this.requestedOn = requestedOn
    this.status = status
  }

  static dueOn(requestedOn: CalendarDate): CalendarDate {
    return addDays(requestedOn, DeletionRequest.DELAY_DAYS)
  }

  /** Lu à l'affichage, jamais stocké, sans tâche de fond. */
  static stage({ requestedOn, today }: { requestedOn: CalendarDate; today: CalendarDate }): DeletionRequestStage {
    const left = daysBetween(today, DeletionRequest.dueOn(requestedOn))
    if (left < 0) return "late"
    return left <= DeletionRequest.WARNING_DAYS ? "soon" : "on_time"
  }

  with(changes: Partial<DeletionRequestFields>): DeletionRequest {
    return new DeletionRequest({ ...this, ...changes })
  }

  get isPending(): boolean {
    return this.status === DeletionRequest.PENDING
  }

  get dueOn(): CalendarDate {
    return DeletionRequest.dueOn(this.requestedOn)
  }

  stage(today: CalendarDate): DeletionRequestStage {
    return DeletionRequest.stage({ requestedOn: this.requestedOn, today })
  }
}
