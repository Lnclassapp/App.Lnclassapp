import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"
import type { ManageOwnPolicy } from "../policies/manage-own-policy.ts"
import type { MessageRepositoryPort } from "../ports/message-repository-port.ts"
import { present } from "./present.ts"

/** Son auteur archive une annonce (brouillon, programmée ou publiée) : elle disparaît pour tous et devient figée. */
export class ArchiveMessage {
  readonly #messages: MessageRepositoryPort
  readonly #policy: ManageOwnPolicy

  constructor({ messages, policy }: { messages: MessageRepositoryPort; policy: ManageOwnPolicy }) {
    this.#messages = messages
    this.#policy = policy
  }

  /** Refus : not_found (inconnue, ou d'un autre auteur), conflict (archivée ou retirée, même depuis la lecture). */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Message>> {
    const message = await this.#messages.findByPublicId({ publicId })
    const allowed = this.#policy.call({ actor, message })
    if (!allowed.ok) return allowed

    // Une seule écriture : une annonce en ligne garde sa date de fin, un brouillon n'en a pas. Retirée depuis la lecture : rien n'est écrit.
    const archived = await this.#messages.update({ message: present(message).with({ status: "archived" }) })
    return archived === null ? failure("conflict") : success(archived)
  }
}
