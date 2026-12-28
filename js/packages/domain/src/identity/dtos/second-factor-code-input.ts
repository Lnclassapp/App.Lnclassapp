import { BackupCodes } from "../entities/backup-codes.ts"
import { Validated, withoutSpaces } from "../validation.ts"

const TOTP_FORMAT = /^\d{6}$/
const BACKUP_FORMAT = new RegExp(`^[1-9A-HJ-NP-Za-km-z]{${BackupCodes.LENGTH}}$`)

export class SecondFactorCodeInput extends Validated {
  static readonly modelKey = "dtos/identity/second_factor_code_input"
  static readonly TOTP_FORMAT = TOTP_FORMAT
  static readonly BACKUP_FORMAT = BACKUP_FORMAT

  readonly code: string | null

  constructor({ code = null }: { readonly code?: string | null } = {}) {
    super()
    this.code = code === null ? null : withoutSpaces(code)
  }

  get isTotp(): boolean {
    return TOTP_FORMAT.test(this.code ?? "")
  }

  get isBackupCode(): boolean {
    return BACKUP_FORMAT.test(this.code ?? "")
  }

  protected validate(): void {
    this.requireFormat("code", this.code, () => this.isTotp || this.isBackupCode)
  }
}
