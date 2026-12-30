import { strip } from "../../shared/natural-key.ts"

export type KnownDeviceAccountFields = {
  readonly publicId: string
  readonly userId: number
  readonly firstName: string | null
  readonly maskedContact: string | null
  readonly lastUsedAt: Date
}

export class KnownDeviceAccount {
  readonly publicId: string
  readonly userId: number
  readonly firstName: string | null
  readonly maskedContact: string | null
  readonly lastUsedAt: Date

  constructor(fields: KnownDeviceAccountFields) {
    this.publicId = fields.publicId
    this.userId = fields.userId
    this.firstName = fields.firstName
    this.maskedContact = fields.maskedContact
    this.lastUsedAt = fields.lastUsedAt
  }

  get initial(): string {
    const [first = ""] = strip(this.firstName ?? "")
    return first.toUpperCase()
  }
}
