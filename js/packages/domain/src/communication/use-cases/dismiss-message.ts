import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"
import type { DismissPolicy } from "../policies/dismiss-policy.ts"
import type { DismissalRepositoryPort } from "../ports/dismissal-repository-port.ts"
import type { MessageRepositoryPort } from "../ports/message-repository-port.ts"
import type { ReadableMessagesPort } from "../ports/readable-messages-port.ts"
import { present } from "./present.ts"

/** Ce que demandent « Masquer » et « Réafficher ». */
export type DismissalDependencies = {
  messages: MessageRepositoryPort
  readable: ReadableMessagesPort
  dismissals: DismissalRepositoryPort
  policy: DismissPolicy
  clock: Clock
}

/** Un élève ou un enseignant masque une annonce qu'il lit, sur tous ses appareils ; une officielle ou illisible est refusée. */
export class DismissMessage {
  readonly #deps: DismissalDependencies

  constructor(deps: DismissalDependencies) {
    this.#deps = deps
  }

  /** Refus : not_found, forbidden ; rien n'est écrit. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Message>> {
    const { messages, readable, dismissals, policy, clock } = this.#deps
    const message = await messages.findByPublicId({ publicId })
    if (message === null) return failure("not_found")

    const now = clock.now()
    const isReadable = await readable.isReadable({ reader: await readable.readerFor({ actor }), publicId, now })
    const allowed = policy.call({ actor, readable: isReadable, authorRole: await messages.authorRole({ message }) })
    if (!allowed.ok) return allowed

    await dismissals.dismiss({ messageId: present(message.id), userId: present(actor).userId, at: now })
    return success(message)
  }
}
