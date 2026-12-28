import { ReadClassroomPolicy } from "@lnclass/domain/classroom/policies/read-classroom-policy"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { PublishedEssentialQuery } from "#server/infrastructure/catalog/queries/published-essential-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"

export default (router: Router): void => {
  // L'ancienne adresse d'une notion vue depuis une classe : la leçon dans cette classe, ancrée sur la notion.
  router.get(
    "/api/classrooms/:classroom_public_id/courses/:course_slug/essentials/:essential_slug",
    roles("teacher", "team"),
    async (c) => {
      const { classroom_public_id: publicId, course_slug: courseSlug, essential_slug: essentialSlug } = c.req.param()
      const classroom = await new ClassroomHeaderQuery().call({ publicId })
      // Une classe archivée n'a plus de page, quel que soit le rôle.
      if (!classroom || classroom.status === "archived") return notFound(c)
      return sendResult(c, new ReadClassroomPolicy().call({ actor: c.var.actor, classroom }), async () => {
        const slug = await new PublishedEssentialQuery().slug({ courseSlug, essentialSlug })
        return slug === null ? notFound(c) : redirectTo(c, `/classrooms/${classroom.publicId}/courses/${courseSlug}#notion-${slug}`)
      })
    },
  )
}
