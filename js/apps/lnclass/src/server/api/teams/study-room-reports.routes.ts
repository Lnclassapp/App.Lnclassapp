import { StudyRoomReportBody, type StudyRoomReportsModel } from "#contracts/teams/study-room-reports.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { StudyRoomActivityQuery } from "#server/infrastructure/classroom/queries/study-room-activity-query.ts"
import { StudyRoomPostDetailsQuery } from "#server/infrastructure/classroom/queries/study-room-post-details-query.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"

const PATH = "/teams/study-room-reports"

/** L'équipe instruit les signalements de la salle de révision (ADR-0153). */
export default (router: Router): void => {
  router.get(`/api${PATH}`, team(), secret(), async (c) => {
    const reported = await new StudyRoomActivityQuery().reportedPosts()
    const posts = await new StudyRoomPostDetailsQuery().call(reported, { moderation: true })
    return c.json<StudyRoomReportsModel>({
      posts: posts.map(({ public_id, authorName, body, classroom, privateStudyRoom }) => ({
        publicId: public_id,
        author: authorName,
        room: (classroom ?? privateStudyRoom)?.name ?? "",
        body,
      })),
    })
  })

  router.patch(`/api${PATH}/:post_public_id`, team(), async (c) => {
    const repository = new StudyRoomActivityRepository()
    const post = await repository.postByPublicId(c.req.param("post_public_id"))
    if (!post) return notFound(c)
    const { operation } = await readJson(c, StudyRoomReportBody)
    if (operation !== "hide" && operation !== "dismiss") return c.json({ error: "invalid" }, 422)
    const result = await repository.resolveReports({
      postId: post.id,
      moderatorId: c.var.actor.userId,
      at: new Date(),
      hide: operation === "hide",
    })
    return sendResult(c, result, () => redirectTo(c, PATH))
  })
}
