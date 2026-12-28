import { ManageClassroomMembersPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-members-policy"
import type { PosterModel } from "#contracts/classroom/posters.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { PosterQuery } from "#server/infrastructure/classroom/queries/poster-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { posterCard } from "./classroom-link.ts"

export default (router: Router): void => {
  router.get("/api/classrooms/:public_id/poster", roles("teacher", "school_admin", "team"), async (c) => {
    const publicId = c.req.param("public_id")
    const classroom = await new ClassroomRepository().findByPublicId({ publicId })
    if (classroom === null) return notFound(c)

    return sendResult(
      c,
      new ManageClassroomMembersPolicy().call({ actor: c.var.actor, classroom }),
      async (): Promise<Response | PosterModel> => {
        const poster = classroom.isActive ? await new PosterQuery().forClassroom({ publicId }) : null
        return poster === null ? notFound(c) : { classroomPublicId: publicId, poster: posterCard(c, poster) }
      },
    )
  })
}
