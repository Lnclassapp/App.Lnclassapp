import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { refuseOutOfLevel, refuseOutOfMaterial } from "./reads-own-level.ts"

export default (router: Router): void => {
  // L'ancienne adresse d'une notion : l'élève la lit dans sa fiche de révision, les autres sur la page de la leçon.
  router.get("/api/courses/:course_slug/essentials/:slug", signedIn(), async (c) => {
    const { course_slug: courseSlug, slug } = c.req.param()
    const essential = await new EssentialRepository().findBySlug({ slug })
    const course = essential && (await new CourseRepository().findBySlug({ slug: courseSlug }))
    // La notion lue sous un autre cours que le sien n'existe pas à cette adresse.
    if (!essential || course?.id !== essential.courseId) return notFound(c)
    const { courseId } = essential
    const refusal = (await refuseOutOfLevel(c, { courseId })) ?? (await refuseOutOfMaterial(c, { courseId }))
    if (refusal) return refusal
    const { actor } = c.var
    return sendResult(c, new ReadPublishedPolicy().call({ actor, content: essential }), () =>
      redirectTo(c, `/courses/${courseSlug}${actor.isStudent ? "/fiche" : ""}#notion-${essential.slug}`),
    )
  })
}
