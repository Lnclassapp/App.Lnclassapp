import { Validated } from "../validation.ts"

export type PinChangeFields = {
  readonly currentPin?: string | null
  readonly pin?: string | null
  readonly pinConfirmation?: string | null
  readonly ip?: string | null
  readonly userAgent?: string | null
}

export class PinChangeInput extends Validated {
  static readonly modelKey = "dtos/identity/pin_change_input"

  readonly currentPin: string | null
  readonly pin: string | null
  readonly pinConfirmation: string | null
  readonly ip: string | null
  readonly userAgent: string | null

  constructor(fields: PinChangeFields = {}) {
    super()
    this.currentPin = fields.currentPin ?? null
    this.pin = fields.pin ?? null
    this.pinConfirmation = fields.pinConfirmation ?? null
    this.ip = fields.ip ?? null
    this.userAgent = fields.userAgent ?? null
  }

  protected validate(): void {
    this.requirePin("current_pin", this.currentPin)
    this.requirePin("pin", this.pin)
    this.requirePinConfirmation(this.pin, this.pinConfirmation)
  }
}
