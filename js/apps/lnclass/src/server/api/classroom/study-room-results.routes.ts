import { db } from "@lnclass/db"
import type { StudyRoomViewer } from "@lnclass/domain/classroom/entities/study-room-viewer"
import { StudyRoomResultsPolicy } from "@lnclass/domain/classroom/policies/study-room-results-policy"
import { GradeStudyRoomCopy } from "@lnclass/domain/classroom/use-cases/grade-study-room-copy"
import { PublishStudyRoomAnswerKey } from "@lnclass/domain/classroom/use-cases/publish-study-room-answer-key"
import { ReadStudyRoomResults } from "@lnclass/domain/classroom/use-cases/read-study-room-results"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { AnswerKeyBody, GradeBody, type StudyRoomResultsModel } from "#contracts/classroom/study-room-results.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import type { StudyRoomSessionRow } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { StudyRoomResultsRepository } from "#server/infrastructure/classroom/repositories/study-room-results-repository.ts"
import { inStudyRoom, STUDY_ROOM } from "./study-room-activity.ts"
import { settleSession } from "./study-room-lifecycle.ts"
import { studyRoomAnswers, studyRoomQuestion } from "./study-room-subject.ts"

const SESSION = `${STUDY_ROOM}/seances/:public_id`
const TEXTS = "classroom.study_room_results"

type Ended = { access: StudyRoomAccess; session: StudyRoomSessionRow; viewer: StudyRoomViewer; path: string }

/** Une séance de la salle, close si elle est échue. */
const inSession = (action: (c: AppContext, ended: Ended) => Promise<Response>) =>
  inStudyRoom(async (c, access) => {
    const { kind, room, actor, guest, isStudent, announce } = access
    const found = await access
      .sessions()
      .selectAll()
      .where("public_id", "=", c.req.param("public_id") ?? "")
      .executeTakeFirst()
    if (!found) return notFound(c)
    return action(c, {
      access,
      session: await settleSession(found),
      viewer: { userId: actor?.userId ?? null, invitationId: guest?.id ?? null, student: isStudent, grader: announce || guest !== null },
      path: `/salle-de-revision/${kind}/${room.public_id}/seances/${found.public_id}`,
    })
  })

const deps = () => ({ policy: StudyRoomResultsPolicy.read, results: new StudyRoomResultsRepository(), clock: systemClock })

type Texts = { done: string; invalid: string; conflict?: string }
/** Une écriture revient à l'écran des résultats avec son message ; trop tôt ou trop tard, à la séance. */
function finish(c: AppContext, path: string, result: Result, { done, invalid, conflict = invalid }: Texts): Response {
  const results = `${path}/resultats`
  if (result.ok) return redirectTo(c, results, { notice: t(`${TEXTS}.${done}`) })
  switch (result.code) {
    case "invalid":
      return redirectTo(c, results, { alert: t(`${TEXTS}.${invalid}`) })
    case "conflict":
      return redirectTo(c, results, { alert: t(`${TEXTS}.${conflict}`) })
    case "unavailable":
    case "expired":
      return redirectTo(c, path)
    default:
      return notFound(c)
  }
}

export default (router: Router): void => {
  router.get(
    `${SESSION}/resultats`,
    open(),
    secret(),
    inSession(async (c, { access, session, viewer, path }) => {
      const result = await new ReadStudyRoomResults(deps()).call({ sessionId: session.id, viewer })
      if (!result.ok) return result.code === "unavailable" || result.code === "expired" ? redirectTo(c, path) : notFound(c)

      const { questions, scale, key, copies, ranking, canRank, canReadCopies, canGrade, canPublish } = result.value
      return c.json<StudyRoomResultsModel>({
        publicId: session.public_id,
        title: session.title,
        room: { kind: access.kind, publicId: access.room.public_id },
        questions: questions.map(studyRoomQuestion),
        scale,
        key,
        copies: copies.map(({ studentPublicId, answers, mark, ...copy }) => ({
          ...copy,
          studentPublicId: canGrade ? studentPublicId : null,
          answers: studyRoomAnswers(answers),
          mark: canGrade || copy.own ? mark : null,
        })),
        ranking: canRank ? [...ranking] : [],
        canReadCopies,
        canGrade,
        canPublish,
      })
    }),
  )

  router.patch(
    `${SESSION}/corrige`,
    open(),
    inSession(async (c, { session, viewer, path }) => {
      const { entries } = await readJson(c, AnswerKeyBody)
      const result = await new PublishStudyRoomAnswerKey(deps()).call({ sessionId: session.id, viewer, entries })
      return finish(c, path, result, { done: "published", invalid: "publish_invalid", conflict: "publish_conflict" })
    }),
  )

  router.patch(
    `${SESSION}/notes/:student_public_id`,
    open(),
    inSession(async (c, { session, viewer, path }) => {
      const participation = await db()
        .selectFrom("study_room_participations")
        .innerJoin("users", "users.id", "study_room_participations.student_id")
        .select("study_room_participations.student_id")
        .where("study_room_participations.study_room_session_id", "=", session.id)
        .where("users.public_id", "=", c.req.param("student_public_id") ?? "")
        .executeTakeFirst()
      if (!participation) return notFound(c)
      const { marks, comment } = await readJson(c, GradeBody)
      const result = await new GradeStudyRoomCopy(deps()).call({
        sessionId: session.id,
        viewer,
        studentId: participation.student_id,
        marks: marks ?? {},
        comment,
      })
      return finish(c, path, result, { done: "graded", invalid: "grade_invalid" })
    }),
  )
}
