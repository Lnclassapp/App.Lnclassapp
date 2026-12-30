import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import type { Result } from "../../shared/result.ts"
import type { Contact } from "../entities/contact.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { ContactRepositoryPort } from "../ports/contact-repository-port.ts"

type Dependencies = { contacts: ContactRepositoryPort; policy: ManageCrmPolicy; clock: Clock }

export class ArchiveContact {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, not_found */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Contact>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    return this.#deps.contacts.archive({ publicId, at: this.#deps.clock.now() })
  }
}
