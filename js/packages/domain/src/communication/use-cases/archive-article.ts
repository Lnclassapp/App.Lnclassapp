import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Article } from "../entities/article.ts"
import type { ArticleWriting } from "./create-article.ts"
import { present } from "./present.ts"

/** L'équipe archive un article publié : son adresse répond 410, il se remet en ligne ; geste au journal. */
export class ArchiveArticle {
  readonly #deps: ArticleWriting

  constructor(deps: ArticleWriting) {
    this.#deps = deps
  }

  /** → l'article relu, archivé. Refus : forbidden, not_found, conflict { base: ["transition_not_allowed"] }. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<Article>> {
    const { articles, auditLog, transaction, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const article = await articles.findByPublicId({ publicId })
    if (article === null) return failure("not_found")

    const transition = transitionContentStatus({ from: article.status, to: "archived", parentPublished: true })
    if (!transition.ok) return transition

    const moved = await transaction.call(async () => {
      const at = clock.now()
      if (!(await articles.transition({ id: present(article.id), to: "archived", at }))) return false

      await auditLog.record({
        action: "article.archived",
        actorId: present(actor).userId,
        subjectType: "Article",
        subjectId: article.id,
        metadata: { public_id: publicId, from: article.status },
        at,
      })
      return true
    })
    // Un geste concurrent l'a déjà fait entre la lecture et l'écriture : rien n'est réécrit ni journalisé.
    if (!moved) return failure("conflict", { base: ["transition_not_allowed"] })

    return success(present(await articles.findByPublicId({ publicId })))
  }
}
