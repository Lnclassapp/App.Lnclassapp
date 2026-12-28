import type { Actor } from "../../identity/entities/actor.ts"
import { Contact as Phone } from "../../identity/entities/contact.ts"
import { squish, strip } from "../../identity/validation.ts"
import { failure, type Result } from "../../shared/result.ts"
import { Contact } from "../entities/contact.ts"
import { isOneOf } from "../one-of.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { ContactRepositoryPort } from "../ports/contact-repository-port.ts"

type Input = {
  actor: Actor | null
  schoolId: number
  fullName: string | null
  position: string | null
  phone: string | null
  note: string | null
}

export class AddContact {
  readonly #deps: { contacts: ContactRepositoryPort; policy: ManageCrmPolicy }

  constructor(deps: { contacts: ContactRepositoryPort; policy: ManageCrmPolicy }) {
    this.#deps = deps
  }

  /** → forbidden, invalid (full_name, position, phone, note) */
  async call({ actor, schoolId, fullName, position, phone, note }: Input): Promise<Result<Contact>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const name = squish(fullName ?? "")
    const text = strip(note ?? "") || null
    const number = Phone.normalize(phone)
    const errors: Record<string, string[]> = {}
    if (name === "") errors.full_name = ["blank"]
    else if ([...name].length > Contact.NAME_MAX) errors.full_name = ["too_long"]
    const known = isOneOf(Contact.POSITIONS, position) ? position : null
    if (known === null) errors.position = ["inclusion"]
    if (strip(phone ?? "") !== "" && number === null) errors.phone = ["invalid"]
    if (text !== null && [...text].length > Contact.NOTE_MAX) errors.note = ["too_long"]
    if (known === null || Object.keys(errors).length > 0) return failure("invalid", errors)

    return this.#deps.contacts.create({
      contact: new Contact({
        publicId: null,
        schoolId,
        fullName: name,
        position: known,
        phone: number,
        note: text,
        createdById: allowed.value.userId,
        archivedAt: null,
      }),
    })
  }
}
