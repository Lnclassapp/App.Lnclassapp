import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ArticleInput } from "../dtos/article-input.ts"
import type { Article } from "../entities/article.ts"
import type { ManageArticlesPolicy } from "../policies/manage-articles-policy.ts"
import type { ArticleRepositoryPort } from "../ports/article-repository-port.ts"
import { present } from "./present.ts"

/** Ce que demande tout geste qui écrit un article. */
export type ArticleWriting = {
  articles: ArticleRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageArticlesPolicy
  clock: Clock
}

/** L'équipe admin ou content crée un article du blog en brouillon, dont elle est l'autrice ; geste au journal. */
export class CreateArticle {
  readonly #deps: ArticleWriting

  constructor(deps: ArticleWriting) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (saisie, couverture inconnue). */
  async call({ actor, dto }: { actor: Actor | null; dto: ArticleInput }): Promise<Result<Article>> {
    const { articles, auditLog, transaction, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const { userId } = present(actor)
    return transaction.call(async () => {
      const at = clock.now()
      const created = await articles.create({ dto, authorId: userId, at })
      if (created.ok) {
        const { id, publicId } = created.value
        await auditLog.record({
          action: "article.created",
          actorId: userId,
          subjectType: "Article",
          subjectId: id,
          metadata: { public_id: publicId },
          at,
        })
      }
      return created
    })
  }
}
