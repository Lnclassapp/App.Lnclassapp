import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Illustration } from "../entities/illustration.ts"
import type { ManageIllustrationsPolicy } from "../policies/manage-illustrations-policy.ts"
import type { IllustrationRepositoryPort } from "../ports/illustration-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  illustrations: IllustrationRepositoryPort
  transaction: TransactionPort
  policy: ManageIllustrationsPolicy
  clock: Clock
}

/** L'équipe retire une illustration du choix des auteurs ; les annonces qui la portent la gardent, rien n'est supprimé. */
export class RetireIllustration {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Un second retrait garde la première date (IllustrationRepositoryPort.retire). Refus : forbidden, not_found. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Illustration | null>> {
    const { illustrations, transaction, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const illustration = await illustrations.findByPublicId({ publicId })
    if (illustration === null) return failure("not_found")

    return success(await transaction.call(() => illustrations.retire({ id: present(illustration.id), at: clock.now() })))
  }
}
