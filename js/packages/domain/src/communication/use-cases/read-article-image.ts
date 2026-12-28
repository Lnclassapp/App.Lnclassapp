import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ReadArticlePolicy } from "../policies/read-article-policy.ts"
import type { ArticleImageStorePort } from "../ports/article-image-store-port.ts"

/**
 * public : l'image d'un article publié se garde en cache public ; toute autre, lue par qui gère le blog, jamais.
 * data : lit les octets à l'appel seulement : un navigateur qui a déjà l'image publique n'en a pas besoin.
 */
export type ReadableArticleImage = {
  readonly contentType: string
  readonly public: boolean
  readonly data: () => Promise<Uint8Array | null>
}

/** Lit les octets d'une image d'article sous la règle de lecture de son article. */
export class ReadArticleImage {
  readonly #images: ArticleImageStorePort
  readonly #policy: ReadArticlePolicy

  constructor({ images, policy }: { images: ArticleImageStorePort; policy: ReadArticlePolicy }) {
    this.#images = images
    this.#policy = policy
  }

  /**
   * Refus : not_found (image inconnue ; brouillon, archivé ou non rattachée pour qui ne gère pas le blog).
   * Le fichier n'est jamais lu avant la règle de lecture : une image refusée ne coûte pas une lecture du bucket.
   */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<ReadableArticleImage>> {
    const image = await this.#images.find({ publicId })
    if (image === null) return failure("not_found")
    // Une image n'a pas de page « retirée » : un archivé est introuvable, comme un brouillon (ADR-0074 §4.4).
    if (!this.#policy.call({ actor, article: { status: image.articleStatus } }).ok) return failure("not_found")

    return success({
      contentType: image.contentType,
      public: image.articleStatus === "published",
      data: () => this.#images.download({ publicId }),
    })
  }
}
