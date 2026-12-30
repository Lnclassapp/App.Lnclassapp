import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { IllustrationInput } from "../dtos/illustration-input.ts"
import type { Illustration } from "../entities/illustration.ts"
import type { ManageIllustrationsPolicy } from "../policies/manage-illustrations-policy.ts"
import type { IllustrationRepositoryPort } from "../ports/illustration-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = { illustrations: IllustrationRepositoryPort; transaction: TransactionPort; policy: ManageIllustrationsPolicy }

/** L'équipe renomme une illustration de la bibliothèque ; son dessin ne change pas. */
export class RenameIllustration {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Les 8 illustrations de base n'ont pas de publicId (AV-10). Refus : forbidden, not_found, invalid (name). */
  async call(input: { actor: Actor | null; publicId: string; dto: IllustrationInput }): Promise<Result<Illustration | null>> {
    const { actor, publicId, dto } = input
    const { illustrations, transaction, policy } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const illustration = await illustrations.findByPublicId({ publicId })
    if (illustration === null) return failure("not_found")
    if (!dto.isValid()) return failure("invalid", dto.errors.toRecord())

    return success(await transaction.call(() => illustrations.rename({ id: present(illustration.id), name: dto.name })))
  }
}
