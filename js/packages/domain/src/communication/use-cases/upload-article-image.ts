import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ArticleImageInput } from "../dtos/article-image-input.ts"
import { ArticleImage } from "../entities/article-image.ts"
import type { ManageArticlesPolicy } from "../policies/manage-articles-policy.ts"
import type { ArticleImageStorePort, StoredImage } from "../ports/article-image-store-port.ts"
import type { ArticleRepositoryPort } from "../ports/article-repository-port.ts"

type Dependencies = { images: ArticleImageStorePort; articles: ArticleRepositoryPort; policy: ManageArticlesPolicy }

/** L'équipe Administration et Contenu envoie une image d'article, vérifiée et sans métadonnées, rattachée à aucun article. */
export class UploadArticleImage {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * articlePublicId : l'article en cours de modification, null à la création (la limite est alors tenue par l'éditeur, puis
   * par l'enregistrement). Refus : forbidden, not_found, invalid { file: [raison] }.
   */
  async call(input: { actor: Actor | null; dto: ArticleImageInput; articlePublicId?: string | null }): Promise<Result<StoredImage>> {
    const { actor, dto, articlePublicId = null } = input
    const { images, articles, policy } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    if (articlePublicId !== null) {
      const article = await articles.findByPublicId({ publicId: articlePublicId })
      if (article === null) return failure("not_found")
      if (article.images.length >= ArticleImage.MAX_PER_ARTICLE) {
        dto.errors.add("file", { code: "too_many", count: ArticleImage.MAX_PER_ARTICLE })
        return failure("invalid", dto.errors.toRecord())
      }
    }
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const { data, contentType, width, height } = dto
    return success(await images.store({ data, contentType, width, height }))
  }
}
