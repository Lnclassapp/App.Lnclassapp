import { Errors } from "../shared/errors.ts"
import { isBlank } from "../shared/natural-key.ts"
import { Contact } from "./entities/contact.ts"
import { Pin } from "./entities/pin.ts"

/** String#gsub(/\s/, "") : le \s de Ruby est ASCII. */
export const withoutSpaces = (text: string): string => text.replace(/[\t-\r ]/g, "")

/** Un objet qui se juge lui-même : isValid relit les règles et remplit errors, comme valid? en Rails. Les clés d'erreur gardent le nom Rails de l'attribut. */
export abstract class Validated {
  errors = new Errors()

  get isValid(): boolean {
    this.errors = new Errors()
    this.validate()
    return this.errors.empty
  }

  protected abstract validate(): void

  /** presence: true, puis format: { allow_blank: true }. */
  protected requireFormat(attribute: string, value: string | null, isWellFormed: (value: string) => boolean): void {
    if (value === null || isBlank(value)) this.errors.add(attribute, "blank")
    else if (!isWellFormed(value)) this.errors.add(attribute, "invalid")
  }

  protected requirePresence(attribute: string, value: string | null): void {
    if (isBlank(value)) this.errors.add(attribute, "blank")
  }

  protected requireInclusion(attribute: string, value: string | null, allowed: readonly string[]): void {
    if (value === null || !allowed.includes(value)) this.errors.add(attribute, "inclusion")
  }

  protected requireName(attribute: string, value: string | null, maximum: number, format: RegExp): void {
    this.requirePresence(attribute, value)
    if (value === null) return
    if ([...value].length > maximum) this.errors.add(attribute, { code: "too_long", count: maximum })
    if (!isBlank(value) && !format.test(value)) this.errors.add(attribute, "invalid")
  }

  protected requirePin(attribute: string, value: string | null): void {
    this.requireFormat(attribute, value, Pin.isValid)
  }

  /** Comme Rails, une confirmation absente (nil) n'est pas comparée ; une confirmation vide l'est. */
  protected requirePinConfirmation(pin: string | null, confirmation: string | null): void {
    if (confirmation !== null && confirmation !== pin) this.errors.add("pin_confirmation", "confirmation")
  }

  /** Un numéro saisi mais hors format ne se dit pas « obligatoire ». */
  protected requireContact(contact: string | null, raw: string): void {
    if (contact === null) this.errors.add("contact", isBlank(raw) ? "blank" : "invalid")
  }
}

/** Un champ « numéro » : sa forme normalisée, et la saisie telle quelle, re-affichée après un refus. */
export const contactEntry = (raw: string | null | undefined): { contact: string | null; raw: string } => ({
  contact: Contact.normalize(raw),
  raw: raw ?? "",
})
