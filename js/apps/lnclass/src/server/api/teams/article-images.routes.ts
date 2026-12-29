import { ArticleImageInput } from "@lnclass/domain/communication/dtos/article-image-input"
import { ManageArticlesPolicy } from "@lnclass/domain/communication/policies/manage-articles-policy"
import { UploadArticleImage } from "@lnclass/domain/communication/use-cases/upload-article-image"
import type { ArticleImageRefusalModel, UploadedArticleImageModel } from "#contracts/teams/article-images.ts"
import { articleImageSrc } from "#server/api/communication/article-body.ts"
import { FILE_BODY_BYTES, limitBody, mediaType, queryParam, readMultipart } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { team } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"

export default (router: Router): void => {
  // ?article= : l'article en cours de modification ; absent à la création (UDR-0067 §3.0).
  router.post("/api/teams/blog/images", team(), limitBody(FILE_BODY_BYTES), async (c) => {
    const result = await new UploadArticleImage({
      images: new ArticleImageStore(),
      articles: new ArticleRepository(),
      policy: new ManageArticlesPolicy(),
    }).call({ actor: c.var.actor, dto: await imageInput(c), articlePublicId: queryParam(c, "article")?.trim() || null })
    // L'éditeur affiche la raison telle quelle (UDR-0067 §3.4.3).
    if (!result.ok && result.code === "invalid") {
      const [error] = Object.values(translateErrors([result.errors], { modelKey: ArticleImageInput.modelKey })).flat()
      if (error === undefined) throw new Error("image refusée sans raison")
      return c.json({ error } satisfies ArticleImageRefusalModel, 422)
    }
    return sendResult(c, result, ({ publicId, sgid, width, height }) =>
      c.json({ public_id: publicId, sgid, url: articleImageSrc(publicId), width, height } satisfies UploadedArticleImageModel, 201),
    )
  })
}

/** Seul un vrai fichier téléversé compte ; un texte à sa place vaut une absence. */
async function imageInput(c: AppContext): Promise<ArticleImageInput> {
  const file = mediaType(c) === "multipart/form-data" ? (await readMultipart(c)).file("article_image[file]") : null
  return new ArticleImageInput({ file: file && { size: file.bytes.length, read: () => file.bytes } })
}
