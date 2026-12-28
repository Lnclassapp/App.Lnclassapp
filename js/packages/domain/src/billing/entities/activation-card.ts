import type { CalendarDate } from "../../shared/calendar-date.ts"
import { ActivationCode } from "./activation-code.ts"

const STATES = ["issued", "activated", "cancelled"] as const
export type ActivationCardState = (typeof STATES)[number]

export type ActivationCardFields = {
  id?: number | null
  publicId?: string | null
  batchId?: number | null
  relayPointId?: number | null
  serial?: number | null
  code?: string | null
  priceXof?: number
  validUntil?: CalendarDate | null
  state?: ActivationCardState
  studentId?: number | null
  schoolId?: number | null
  activatedAt?: Date | null
  cancelledAt?: Date | null
  cancelledById?: number | null
  cancelReason?: string | null
}

/** Une carte d'activation ; activée, elle est l'abonnement de l'élève (ADR-0126). */
export class ActivationCard {
  static readonly STATES = STATES

  readonly id: number | null
  readonly publicId: string | null
  readonly batchId: number | null
  readonly relayPointId: number | null
  readonly serial: number | null
  readonly code: string | null
  readonly priceXof: number
  readonly validUntil: CalendarDate | null
  readonly state: ActivationCardState
  readonly studentId: number | null
  readonly schoolId: number | null
  readonly activatedAt: Date | null
  readonly cancelledAt: Date | null
  readonly cancelledById: number | null
  readonly cancelReason: string | null

  constructor(fields: ActivationCardFields) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.batchId = fields.batchId ?? null
    this.relayPointId = fields.relayPointId ?? null
    this.serial = fields.serial ?? null
    this.code = fields.code ?? null
    this.priceXof = fields.priceXof ?? 0
    this.validUntil = fields.validUntil ?? null
    this.state = fields.state ?? "issued"
    this.studentId = fields.studentId ?? null
    this.schoolId = fields.schoolId ?? null
    this.activatedAt = fields.activatedAt ?? null
    this.cancelledAt = fields.cancelledAt ?? null
    this.cancelledById = fields.cancelledById ?? null
    this.cancelReason = fields.cancelReason ?? null
  }

  with(changes: ActivationCardFields): ActivationCard {
    return new ActivationCard({ ...this, ...changes })
  }

  get isIssued(): boolean {
    return this.state === "issued"
  }

  get isActivated(): boolean {
    return this.state === "activated"
  }

  get isCancelled(): boolean {
    return this.state === "cancelled"
  }

  /** Une carte offerte (prix 0) abonne mais ne compte ni dans le dû ni dans les commissions. */
  get isPaid(): boolean {
    return this.priceXof > 0
  }

  get serialLabel(): string {
    return String(this.serial ?? "").padStart(6, "0")
  }

  get displayCode(): string {
    return ActivationCode.format(this.code)
  }
}
