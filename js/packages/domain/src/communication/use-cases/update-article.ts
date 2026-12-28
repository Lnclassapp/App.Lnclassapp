import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { ArticleInput } from "../dtos/article-input.ts"
import type { Article } from "../entities/article.ts"
import type { ArticleWriting } from "./create-article.ts"
import { present } from "./present.ts"

/** L'équipe modifie un article dans son état ; un article publié n'est jamais rendu incomplet ; geste au journal. */
export class UpdateArticle {
  readonly #deps: ArticleWriting

  constructor(deps: ArticleWriting) {
    this.#deps = deps
  }

  /**
   * dto.images (les images du texte) est posé par l'appelant.
   * Refus : forbidden, not_found, invalid (saisie, règle de publication d'un article publié, couverture).
   */
  async call(input: { actor: Actor | null; publicId: string; dto: ArticleInput }): Promise<Result<Article>> {
    const { actor, publicId, dto } = input
    const { articles, auditLog, transaction, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const current = await articles.findByPublicId({ publicId })
    if (current === null) return failure("not_found")
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    // ADR-0074 §4.2 : un article en ligne ne perd jamais son résumé ni un texte de remplacement par une modification.
    if (current.isPublished) {
      const errors = dto.toArticle({ status: current.status }).publicationErrors
      if (Object.keys(errors).length > 0) return failure("invalid", errors)
    }

    return transaction.call(async () => {
      const at = clock.now()
      const updated = await articles.update({ id: present(current.id), dto, at })
      if (updated.ok) {
        await auditLog.record({
          action: "article.updated",
          actorId: present(actor).userId,
          subjectType: "Article",
          subjectId: current.id,
          metadata: { public_id: current.publicId, status: current.status },
          at,
        })
      }
      return updated
    })
  }
}
