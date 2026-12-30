import { contactEntry, Validated } from "../validation.ts"

export type CredentialsFields = {
  readonly contact?: string | null
  readonly pin?: string | null
  readonly ip?: string | null
  readonly userAgent?: string | null
  readonly client?: string | null
}

/** Chaque coque Android reconnue par le contrôleur n'admet qu'un rôle (ADR-0086 §4.1, §4.5) ; le site les admet tous. */
const ROLE_FOR_CLIENT: ReadonlyMap<string | null, string> = new Map([
  ["android_student", "student"],
  ["android_teacher", "teacher"],
])
const CLIENTS = ["web", "android_student", "android_teacher"] as const

export class CredentialsInput extends Validated {
  static readonly modelKey: string = "dtos/identity/credentials_input"
  static readonly ROLE_FOR_CLIENT = ROLE_FOR_CLIENT
  static readonly CLIENTS = CLIENTS

  readonly contact: string | null
  readonly pin: string | null
  readonly ip: string | null
  readonly userAgent: string | null
  readonly client: string | null
  readonly rawContact: string

  constructor(fields: CredentialsFields = {}) {
    super()
    ;({ contact: this.contact, raw: this.rawContact } = contactEntry(fields.contact))
    this.pin = fields.pin ?? null
    this.ip = fields.ip ?? null
    this.userAgent = fields.userAgent ?? null
    this.client = fields.client === undefined ? "web" : fields.client
  }

  /** Clé du verrouillage : le numéro normalisé si possible, brut sinon (ADR-0050). */
  get attemptKey(): string {
    return this.contact ?? [...this.rawContact].slice(0, 20).join("")
  }

  admits(role: string): boolean {
    return (ROLE_FOR_CLIENT.get(this.client) ?? role) === role
  }

  protected validate(): void {
    this.requirePresence("contact", this.contact)
    this.requirePin("pin", this.pin)
    this.requireInclusion("client", this.client, CLIENTS)
  }
}
