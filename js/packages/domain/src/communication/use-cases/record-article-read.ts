import type { Actor } from "../../identity/entities/actor.ts"
import type { ContentStatus } from "../../shared/content-status.ts"
import { type Result, success } from "../../shared/result.ts"
import { ArticleRead } from "../entities/article-read.ts"
import type { ReadArticlePolicy } from "../policies/read-article-policy.ts"
import type { ArticleRepositoryPort } from "../ports/article-repository-port.ts"
import type { ErrorReporterPort } from "../ports/error-reporter-port.ts"

type Dependencies = {
  articles: ArticleRepositoryPort
  policy: ReadArticlePolicy
  reporter: ErrorReporterPort
  /** Dit si une erreur est une panne du stockage, que le compteur avale ; toute autre est un bogue et remonte. */
  recoverable: (error: unknown) => boolean
}

/** Compte la lecture d'un article publié, ni par l'équipe, ni par un robot, ni par un préchargement. */
export class RecordArticleRead {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** headers : les en-têtes par leur nom. → true : lecture comptée. Refus : not_found (brouillon), expired (archivé). */
  async call(input: {
    actor: Actor | null
    article: { readonly id: number; readonly status: ContentStatus }
    userAgent: string | null
    headers: Parameters<typeof ArticleRead.isCountable>[0]["headers"]
  }): Promise<Result<boolean>> {
    const { actor, article, userAgent, headers } = input
    const { articles, policy, reporter, recoverable } = this.#deps
    const allowed = policy.call({ actor, article })
    if (!allowed.ok) return allowed
    // L'aperçu de l'équipe (brouillon, archivé) et toute lecture par l'équipe ne comptent pas.
    if (article.status !== "published" || actor?.isTeam) return success(false)
    if (!ArticleRead.isCountable({ userAgent, headers })) return success(false)

    try {
      return success(await articles.incrementReads({ articleId: article.id }))
    } catch (error) {
      if (!recoverable(error)) throw error
      // Une panne du stockage ne bloque jamais la page (ADR-0074 §4.7) : elle est signalée, la lecture n'est pas comptée.
      reporter.report(error, { handled: true, context: { article_id: article.id } })
      return success(false)
    }
  }
}
