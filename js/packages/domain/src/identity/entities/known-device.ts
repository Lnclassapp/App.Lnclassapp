import type { KnownDeviceAccount } from "./known-device-account.ts"

export class KnownDevice {
  static readonly MAX_ACCOUNTS = 3
  /** 90 jours, en millisecondes. */
  static readonly RETENTION = 90 * 86_400_000

  readonly id: number
  readonly accounts: readonly KnownDeviceAccount[]

  constructor({ id, accounts }: { id: number; accounts: readonly KnownDeviceAccount[] }) {
    this.id = id
    this.accounts = accounts
  }

  get isEmpty(): boolean {
    return this.accounts.length === 0
  }

  get primary(): KnownDeviceAccount | null {
    return this.accounts[0] ?? null
  }

  get others(): readonly KnownDeviceAccount[] {
    return this.accounts.slice(1)
  }
}
