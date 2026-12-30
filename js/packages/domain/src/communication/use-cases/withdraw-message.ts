import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Message } from "../entities/message.ts"
import type { WithdrawPolicy } from "../policies/withdraw-policy.ts"
import type { MessageRepositoryPort } from "../ports/message-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  messages: MessageRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: WithdrawPolicy
  clock: Clock
}

/** L'équipe ou la direction retire une annonce : elle disparaît pour son audience, figée pour son auteur ; retrait journalisé. */
export class WithdrawMessage {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : not_found (inconnue, ou hors du droit de l'acteur), conflict (déjà archivée ou retirée). */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Message>> {
    const { messages, auditLog, transaction, policy, clock } = this.#deps
    const message = await messages.findByPublicId({ publicId })
    if (message === null) return failure("not_found")

    const allowed = policy.call({ actor, message, authorRole: await messages.authorRole({ message }) })
    if (!allowed.ok) return allowed

    const at = clock.now()
    const { userId } = present(actor)
    // Le retrait et son journal ensemble : l'acteur est le modérateur, l'auteur reste nommé (ADR-0078 §4.5, sans motif).
    return transaction.call(async () => {
      const withdrawn = await messages.update({ message: message.with({ status: "withdrawn", withdrawnAt: at, withdrawnById: userId }) })
      // Archivée par son auteur depuis la lecture : rien n'est écrit, ni journalisé.
      if (withdrawn === null) return failure("conflict")

      await auditLog.record({
        action: "message.withdrawn",
        actorId: userId,
        at,
        subjectType: "Message",
        subjectId: message.id,
        metadata: { author_id: message.authorId },
      })
      return success(withdrawn)
    })
  }
}
