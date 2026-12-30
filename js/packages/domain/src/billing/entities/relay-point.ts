export type RelayPointFields = {
  id?: number | null
  publicId?: string | null
  name?: string | null
  location?: string | null
  phone?: string | null
  active?: boolean
  schoolIds?: readonly number[]
}

/** Un point relais partenaire, qui vend les cartes en espèces, rattaché à des écoles. */
export class RelayPoint {
  readonly id: number | null
  readonly publicId: string | null
  readonly name: string | null
  readonly location: string | null
  readonly phone: string | null
  readonly active: boolean
  readonly schoolIds: readonly number[]

  constructor(fields: RelayPointFields) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.name = fields.name ?? null
    this.location = fields.location ?? null
    this.phone = fields.phone ?? null
    this.active = fields.active ?? true
    this.schoolIds = fields.schoolIds ?? []
  }
}
