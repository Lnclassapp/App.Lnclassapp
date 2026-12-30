import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Article } from "../entities/article.ts"
import type { ArticleWriting } from "./create-article.ts"
import { present } from "./present.ts"

/** L'équipe publie un brouillon complet, ou remet en ligne un article archivé à sa date d'origine ; geste au journal. */
export class PublishArticle {
  readonly #deps: ArticleWriting

  constructor(deps: ArticleWriting) {
    this.#deps = deps
  }

  /**
   * → l'article relu, publié. Refus : forbidden, not_found, conflict { base: ["transition_not_allowed"] }, invalid (errors
   * nommant title, excerpt, body, cover_alt ou « image_alts.<public_id> »).
   */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Article>> {
    const { articles, auditLog, transaction, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const article = await articles.findByPublicId({ publicId })
    if (article === null) return failure("not_found")

    // Un article n'a pas de parent : il se publie comme un cours.
    const transition = transitionContentStatus({ from: article.status, to: "published", parentPublished: true })
    if (!transition.ok) return transition

    const errors = article.publicationErrors
    if (Object.keys(errors).length > 0) return failure("invalid", errors)

    const moved = await transaction.call(async () => {
      const at = clock.now()
      if (!(await articles.transition({ id: present(article.id), to: "published", at }))) return false

      await auditLog.record({
        action: "article.published",
        actorId: present(actor).userId,
        subjectType: "Article",
        subjectId: article.id,
        metadata: { public_id: publicId, from: article.status, republished: article.isArchived },
        at,
      })
      return true
    })
    // Un geste concurrent l'a déjà fait entre la lecture et l'écriture : rien n'est réécrit ni journalisé.
    if (!moved) return failure("conflict", { base: ["transition_not_allowed"] })

    return success(present(await articles.findByPublicId({ publicId })))
  }
}
