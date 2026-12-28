import { Contact } from "../entities/contact.ts"
import { PinRecoveryCode } from "../entities/pin-recovery-code.ts"
import { Validated, withoutSpaces } from "../validation.ts"

const CODE_FORMAT = new RegExp(`^\\d{${PinRecoveryCode.LENGTH}}$`)

export type PinResetFields = {
  readonly contact?: string | null
  readonly code?: string | null
  readonly pin?: string | null
  readonly pinConfirmation?: string | null
  readonly ip?: string | null
}

export class PinResetInput extends Validated {
  static readonly modelKey = "dtos/identity/pin_reset_input"
  static readonly CODE_FORMAT = CODE_FORMAT

  readonly contact: string | null
  readonly code: string | null
  readonly pin: string | null
  readonly pinConfirmation: string | null
  readonly ip: string | null

  constructor(fields: PinResetFields = {}) {
    super()
    this.contact = Contact.normalize(fields.contact)
    this.code = fields.code == null ? null : withoutSpaces(fields.code)
    this.pin = fields.pin ?? null
    this.pinConfirmation = fields.pinConfirmation ?? null
    this.ip = fields.ip ?? null
  }

  protected validate(): void {
    this.requirePresence("contact", this.contact)
    this.requireFormat("code", this.code, (code) => CODE_FORMAT.test(code))
    this.requirePin("pin", this.pin)
    this.requirePinConfirmation(this.pin, this.pinConfirmation)
  }
}
