import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ManageArticlesPolicy } from "./manage-articles-policy.ts"

/** Publié : tous ; qui gère : tout état ; archivé : expired (410) ; brouillon : introuvable. */
export class ReadArticlePolicy {
  call({ actor, article }: { actor: Actor | null; article: { readonly status: string | null } }): Result {
    if (article.status === "published" || new ManageArticlesPolicy().call({ actor }).ok) return success()

    return failure(article.status === "archived" ? "expired" : "not_found")
  }
}
