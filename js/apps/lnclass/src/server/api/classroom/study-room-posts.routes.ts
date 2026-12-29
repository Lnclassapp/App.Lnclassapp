import { ReportStudyRoomPost } from "@lnclass/domain/classroom/use-cases/report-study-room-post"
import { systemClock } from "@lnclass/domain/shared/clock"
import { charLength, isBlank, strip } from "@lnclass/domain/shared/natural-key"
import {
  StudyRoomPostBody,
  type StudyRoomPostModel,
  type StudyRoomPostsModel,
  StudyRoomPostsQueryInput,
} from "#contracts/classroom/study-room-posts.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { forbidden, notFound, redirectTo } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { StudyRoomActivityQuery } from "#server/infrastructure/classroom/queries/study-room-activity-query.ts"
import {
  type StudyRoomPostDetails,
  StudyRoomPostDetailsQuery,
} from "#server/infrastructure/classroom/queries/study-room-post-details-query.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"
import { StudyRoomReportRepository } from "#server/infrastructure/classroom/repositories/study-room-report-repository.ts"
import { inStudyRoom, roomHeader, STUDY_ROOM } from "./study-room-activity.ts"
import { inCurrentRoom } from "./study-room-lock.ts"

const POSTS = `${STUDY_ROOM}/recre`
const POST = `${POSTS}/:public_id`
const BODY_MAX = 2_000
const PAUSE_MS = 3_000
const MUTE_MS = 3_600_000

const NOTICES = ["saved", "reported", "muted"] as const
const ALERTS = ["invalid", "closed", "suspended", "slow"] as const
type Feedback = (typeof NOTICES)[number] | (typeof ALERTS)[number]
type Outcome = Feedback | "forbidden" | "not_found"

/** Tout geste ramène aux messages, avec ce qu'il a donné. */
function answer(c: AppContext, { kind, room }: StudyRoomAccess, outcome: Outcome): Response {
  if (outcome === "not_found") return notFound(c)
  if (outcome === "forbidden") return forbidden(c)
  const message = t(`classroom.study_room_posts.feedback.${outcome}`)
  const isNotice = (NOTICES as readonly string[]).includes(outcome)
  return redirectTo(c, `/salle-de-revision/${kind}/${room.public_id}/recre`, isNotice ? { notice: message } : { alert: message })
}

const quotedPost = ({ public_id, authorName }: { public_id: string; authorName: string | null }) => ({
  publicId: public_id,
  author: authorName,
})
const quotedSession = ({ public_id, title }: { public_id: string; title: string }) => ({ publicId: public_id, title })

const postModel =
  (access: StudyRoomAccess) =>
  (post: StudyRoomPostDetails): StudyRoomPostModel => {
    const replyTo = post.replyTo?.hidden_at === null ? quotedPost(post.replyTo) : null
    return {
      publicId: post.public_id,
      author: post.authorName,
      body: post.body,
      at: post.created_at.toISOString(),
      own: post.author_id !== null && post.author_id === access.actor?.userId,
      replyTo,
      session: replyTo === null && post.session ? quotedSession(post.session) : null,
      canMute: access.announce && post.authorRole === "student",
    }
  }

type Input = { body: string; replyTo: string; subject: string }

async function postAnnouncement(access: StudyRoomAccess, { body, replyTo, subject }: Input): Promise<Outcome> {
  if (!access.announce) return "forbidden"
  if (!isBlank(replyTo) || !isBlank(subject)) return "invalid"
  await new StudyRoomActivityRepository().post(access, { kind: "announcement", body })
  return "saved"
}

async function postMessage(access: StudyRoomAccess, { body, replyTo, subject }: Input, now: Date): Promise<Outcome> {
  const query = new StudyRoomActivityQuery()
  if (await query.isComposing(access, now)) return "closed"
  if (await query.isMuted(access, now)) return "suspended"
  const [replies, discusses] = [!isBlank(replyTo), !isBlank(subject)]
  if (replies && discusses) return "invalid"
  if (await query.hasPostedSince(access, new Date(now.getTime() - PAUSE_MS))) return "slow"

  const parent = replies ? await query.post(access, replyTo) : undefined
  const session = discusses ? await query.session(access, subject) : undefined
  if ((replies && !parent) || (discusses && !session)) return "not_found"
  await new StudyRoomActivityRepository().post(access, {
    kind: "message",
    body,
    replyToId: parent?.id ?? null,
    sessionId: session?.id ?? null,
  })
  return "saved"
}

/** Un geste sur un message visible de la salle, avec le rôle de son auteur. */
const onPost = (action: (c: AppContext, access: StudyRoomAccess, post: StudyRoomPostDetails) => Promise<Outcome>) =>
  inStudyRoom(async (c, access) => {
    const row = await new StudyRoomActivityQuery().post(access, c.req.param("public_id") ?? "")
    const [post] = row ? await new StudyRoomPostDetailsQuery().call([row]) : []
    return post ? answer(c, access, await action(c, access, post)) : notFound(c)
  })

/** Annonces, échanges et modération de la Récré (ADR-0153). */
export default (router: Router): void => {
  router.get(
    POSTS,
    open(),
    secret(),
    inStudyRoom(async (c, access) => {
      const input = readQuery(c, StudyRoomPostsQueryInput)
      const query = new StudyRoomActivityQuery()
      const details = new StudyRoomPostDetailsQuery()
      const now = new Date()
      const announcements = access.isOfficial ? await details.call(await query.posts(access, "announcement")) : []
      const messages = await details.call(await query.posts(access, "message"))
      const closed = await query.isComposing(access, now)
      const cited = isBlank(input.reply_to) ? undefined : await query.post(access, input.reply_to)
      const [replyTo] = cited ? await details.call([cited]) : []
      const subject = replyTo || isBlank(input.subject) ? undefined : await query.session(access, input.subject)
      const model = postModel(access)
      return c.json<StudyRoomPostsModel>({
        room: await roomHeader(access),
        announcements: announcements.map(model),
        messages: messages.map(model).reverse(),
        closed,
        muted: await query.isMuted(access, now),
        canAnnounce: access.announce,
        announcing: access.announce && (closed || input.mode === "announcement"),
        canReport: access.actor !== null,
        canModerate: access.moderator,
        replyTo: replyTo ? quotedPost(replyTo) : null,
        subject: subject ? quotedSession(subject) : null,
      })
    }),
  )

  router.post(
    POSTS,
    open(),
    inStudyRoom(async (c, access) => {
      const { post_kind: kind, body: written, reply_to: replyTo, subject } = await readJson(c, StudyRoomPostBody)
      if (kind !== "message" && kind !== "announcement") return c.json({ error: "invalid" }, 422)
      const body = strip(written)
      if (body === "" || charLength(body) > BODY_MAX) return answer(c, access, "invalid")
      const outcome = await inCurrentRoom(c, access, (current) => {
        const input = { body, replyTo, subject }
        return kind === "announcement" ? postAnnouncement(current, input) : postMessage(current, input, new Date())
      })
      return answer(c, access, outcome)
    }),
  )

  router.delete(
    POST,
    open(),
    onPost(async (c, access, post) => {
      if (!access.moderator) return "forbidden"
      return inCurrentRoom<Outcome>(c, access, async ({ moderator, actor }) => {
        if (!moderator || !actor) return "forbidden"
        await new StudyRoomActivityRepository().hide({ postId: post.id, moderatorId: actor.userId, at: new Date() })
        return "saved"
      })
    }),
  )

  // Un invité sans compte ne signale pas : un signalement a un auteur.
  router.post(
    `${POST}/signalement`,
    open(),
    onPost(async (c, access, post) => {
      if (!access.actor) return "forbidden"
      return inCurrentRoom<Outcome>(c, access, async ({ actor, isOfficial, room }) => {
        if (!actor) return "forbidden"
        const reported = await new ReportStudyRoomPost({
          policy: () => true,
          reports: new StudyRoomReportRepository(),
          eventLog: new EventLogRepository(),
          clock: systemClock,
        }).call({
          postId: post.id,
          reporterId: actor.userId,
          actor,
          kind: isOfficial ? "classroom" : "private",
          classroomId: isOfficial ? room.id : null,
        })
        if (reported.ok) return "reported"
        if (reported.code !== "forbidden" && reported.code !== "not_found" && reported.code !== "invalid")
          throw new Error(`signalement refusé sans réponse : ${reported.code}`)
        return reported.code
      })
    }),
  )

  router.patch(
    `${POST}/suspension`,
    open(),
    onPost(async (c, access, post) => {
      const { author_id: studentId, authorRole } = post
      if (!access.announce || authorRole !== "student" || studentId === null) return "forbidden"
      return inCurrentRoom<Outcome>(c, access, async ({ announce, actor, room }) => {
        if (!announce || !actor) return "forbidden"
        await new StudyRoomActivityRepository().mute({
          classroomId: room.id,
          studentId,
          teacherId: actor.userId,
          until: new Date(Date.now() + MUTE_MS),
        })
        return "muted"
      })
    }),
  )
}
