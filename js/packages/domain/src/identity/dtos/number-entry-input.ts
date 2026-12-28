import { CredentialsInput } from "./credentials-input.ts"

export class NumberEntryInput extends CredentialsInput {
  static override readonly modelKey: string = "dtos/identity/number_entry_input"

  /** Le code absent (null, pas "") : le numéro seul. */
  get isLookup(): boolean {
    return this.pin === null
  }

  /** Un numéro hors format ne se dit pas « obligatoire » ; il n'est jamais cherché. */
  protected override validate(): void {
    if (!this.isLookup) this.requirePin("pin", this.pin)
    this.requireInclusion("client", this.client, CredentialsInput.CLIENTS)
    this.requireContact(this.contact, this.rawContact)
  }
}
