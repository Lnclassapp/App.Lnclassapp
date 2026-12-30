export type RemittanceFields = {
  id?: number | null
  publicId?: string | null
  relayPointId?: number | null
  amountXof?: number
  receivedAt?: Date | null
  reference?: string | null
  reason?: string | null
  recordedById?: number | null
  createdAt?: Date | null
}

/** Un versement d'un point relais, entier signé, jamais modifié ni supprimé : une erreur se corrige par un versement négatif. */
export class Remittance {
  readonly id: number | null
  readonly publicId: string | null
  readonly relayPointId: number | null
  readonly amountXof: number
  readonly receivedAt: Date | null
  readonly reference: string | null
  readonly reason: string | null
  readonly recordedById: number | null
  readonly createdAt: Date | null

  constructor(fields: RemittanceFields) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.relayPointId = fields.relayPointId ?? null
    this.amountXof = fields.amountXof ?? 0
    this.receivedAt = fields.receivedAt ?? null
    this.reference = fields.reference ?? null
    this.reason = fields.reason ?? null
    this.recordedById = fields.recordedById ?? null
    this.createdAt = fields.createdAt ?? null
  }

  get isCorrection(): boolean {
    return this.amountXof < 0
  }
}
