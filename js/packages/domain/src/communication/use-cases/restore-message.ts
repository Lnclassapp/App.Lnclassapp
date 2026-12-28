import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"
import type { DismissalDependencies } from "./dismiss-message.ts"
import { present } from "./present.ts"

/** « Annuler » et « Réafficher » : reprend une annonce masquée, sous le même droit que pour la masquer. */
export class RestoreMessage {
  readonly #deps: DismissalDependencies

  constructor(deps: DismissalDependencies) {
    this.#deps = deps
  }

  /** Refus : not_found, forbidden ; rien n'est effacé. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Message>> {
    const { messages, readable, dismissals, policy, clock } = this.#deps
    const message = await messages.findByPublicId({ publicId })
    if (message === null) return failure("not_found")

    const isReadable = await readable.isReadable({ reader: await readable.readerFor({ actor }), publicId, now: clock.now() })
    const allowed = policy.call({ actor, readable: isReadable, authorRole: await messages.authorRole({ message }) })
    if (!allowed.ok) return allowed

    await dismissals.restore({ messageId: present(message.id), userId: present(actor).userId })
    return success(message)
  }
}
