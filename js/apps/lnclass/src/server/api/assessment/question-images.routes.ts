import { type ReadableQuestionImage, ReadQuestionImage } from "@lnclass/domain/assessment/use-cases/read-question-image"
import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import { orErrorPage } from "#server/api/shared/error-page.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { log } from "#server/http/log.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"

const PUBLISHED = "max-age=3600, private"
const NEVER_KEPT = "private, no-store"

export default (router: Router): void => {
  // ADR-0105 §4.5 : l'image d'une question se sert sous la règle de lecture de son exercice.
  router.get("/api/images/questions/:public_id", signedIn(), alsoAtRailsPath(), async (c, next) => {
    const publicId = c.req.param("public_id")
    const result = await new ReadQuestionImage({
      images: new QuestionImageStore(),
      exercises: new ExerciseRepository(),
      policy: new ReadPublishedPolicy(),
    }).call({ actor: c.var.actor, publicId })
    const response = await sendResult(c, result, async (image) => {
      const { exercisePublicId } = image
      const refusal = exercisePublicId === null ? null : await refuseOutOfLevel(c, { exercisePublicId })
      return refusal ?? serve(c, publicId, image)
    })
    return orErrorPage(c, next, response)
  })
}

/** Le fichier d'une image ne change jamais : son identifiant suffit à la revalider, sans relire le stockage. */
async function serve(c: AppContext, publicId: string, image: ReadableQuestionImage): Promise<Response> {
  const etag = `"${publicId}"`
  const kept = { "Cache-Control": PUBLISHED, ETag: etag }
  if (image.public && isKnown(c.req.header("if-none-match"), etag)) return new Response(null, { status: 304, headers: kept })

  const data = await image.data()
  if (data === null) {
    log.error("question_image_missing", { publicId })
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
