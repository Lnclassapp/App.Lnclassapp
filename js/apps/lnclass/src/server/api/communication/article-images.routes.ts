import { ReadArticlePolicy } from "@lnclass/domain/communication/policies/read-article-policy"
import { ReadArticleImage, type ReadableArticleImage } from "@lnclass/domain/communication/use-cases/read-article-image"
import { orErrorPage } from "#server/api/shared/error-page.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { log } from "#server/http/log.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"

// L'adresse est versionnée par construction : une ligne ne change jamais de fichier (ADR-0074 §4.4).
const PUBLIC_CACHE = "max-age=31536000, public, immutable"
const NEVER_KEPT = "private, no-store"

export default (router: Router): void => {
  // Le seul chemin d'une image du blog : cache public si l'article est publié, jamais gardée sinon.
  router.get("/api/blog/images/:public_id", open(), alsoAtRailsPath(), async (c, next) => {
    const publicId = c.req.param("public_id")
    const read = new ReadArticleImage({ images: new ArticleImageStore(), policy: new ReadArticlePolicy() })
    const result = await read.call({ actor: c.var.actor, publicId })
    return orErrorPage(c, next, await sendResult(c, result, (image) => serve(c, publicId, image)))
  })
}

/** Publiée, l'image se revalide par son identifiant, sans relire le stockage. */
async function serve(c: AppContext, publicId: string, image: ReadableArticleImage): Promise<Response> {
  const etag = `"${publicId}"`
  const kept = { "Cache-Control": PUBLIC_CACHE, ETag: etag }
  if (image.public && isKnown(c.req.header("if-none-match"), etag)) return new Response(null, { status: 304, headers: kept })

  const data = await image.data()
  if (data === null) {
    log.error("article_image_missing", { publicId })
    // Un 404 n'est jamais gardé : une fois le fichier restauré, l'adresse doit servir l'image.
    c.header("Cache-Control", NEVER_KEPT)
    return notFound(c)
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": image.contentType,
      "Content-Disposition": "inline; filename=\"image\"; filename*=UTF-8''image",
      ...(image.public ? kept : { "Cache-Control": NEVER_KEPT }),
    },
  })
}

const isKnown = (header: string | undefined, etag: string): boolean =>
  (header ?? "").split(",").some((given) => ["*", etag].includes(given.trim().replace(/^W\//, "")))
