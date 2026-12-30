import { StudyRoomRetention } from "@lnclass/domain/classroom/entities/study-room-retention"
import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import { ScheduleStudyRoomSession, type StudyRoomQuestionRow } from "@lnclass/domain/classroom/use-cases/schedule-study-room-session"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import { failure, success } from "@lnclass/domain/shared/result"
import {
  type NewStudyRoomSessionModel,
  NewStudyRoomSessionQuery,
  StudyRoomSessionBody,
  type StudyRoomSessionInput,
  type StudyRoomSessionModel,
  type StudyRoomSessionRowModel,
  type StudyRoomSessionRowState,
  type StudyRoomSessionsModel,
} from "#contracts/classroom/study-room-sessions.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { flashOf, forbidden, notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import {
  StudyRoomActivityQuery,
  type StudyRoomParticipationRow,
} from "#server/infrastructure/classroom/queries/study-room-activity-query.ts"
import {
  type StudyRoomLessonSource,
  StudyRoomLessonSourceQuery,
} from "#server/infrastructure/classroom/queries/study-room-lesson-source-query.ts"
import { type StudyRoomClassroomRow, StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import type { StudyRoomSessionRow } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"
import { CLOSE_STUDY_ROOM_SESSION } from "#server/jobs/classroom/close-study-room-session.job.ts"
import { enqueue } from "#server/jobs/runner.ts"
import { refuseOutOfLevel, refuseOutOfMaterial, teacherScope } from "../catalog/reads-own-level.ts"
import { inStudyRoom, railsDraftKey, roomHeader, STUDY_ROOM } from "./study-room-activity.ts"
import { settleSession } from "./study-room-lifecycle.ts"
import { inCurrentRoom } from "./study-room-lock.ts"
import { frozenQuestions, receivedCopy } from "./study-room-subject.ts"

const SESSIONS = `${STUDY_ROOM}/seances`
const SESSION = `${SESSIONS}/:public_id`
/** Une minute après le début, le bouton dit le temps qui reste. */
const LATE_MS = 60_000

const roomOf = ({ kind, room }: StudyRoomAccess) => ({ kind, publicId: room.public_id, name: room.name })
const sessionPath = ({ kind, room }: StudyRoomAccess, session: { public_id: string }): string =>
  `/salle-de-revision/${kind}/${room.public_id}/seances/${session.public_id}`

const inSession = (action: (c: AppContext, access: StudyRoomAccess, session: StudyRoomSessionRow) => Promise<Response>) =>
  inStudyRoom(async (c, access) => {
    const session = await new StudyRoomActivityQuery().session(access, c.req.param("public_id") ?? "")
    return session ? action(c, access, session) : notFound(c)
  })

/** L'heure d'un champ datetime-local, à Abidjan (UTC) ; une date impossible (30 février) est refusée. */
function parseTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const time = new Date(`${value}Z`)
  return Number.isNaN(time.getTime()) || time.toISOString().slice(0, 16) !== value ? null : time
}

/**
 * Les classes dont le niveau et la série bornent les leçons proposables : la classe elle-même ; pour une salle privée, les
 * classes pilotes de l'élève ; aucune pour un invité.
 */
async function lessonClassrooms({ kind, room, actor, isStudent }: StudyRoomAccess): Promise<StudyRoomClassroomRow[]> {
  if ("level_id" in room) return [room]
  return kind === "privees" && isStudent ? new StudyRoomPilotQuery().call({ actor }).orderBy("classrooms.name").execute() : []
}

type LessonKeys = Pick<StudyRoomSessionInput, "course_slug" | "sheet" | "exercise_public_id">

const refuseCourse = async (c: AppContext, courseSlug: string): Promise<Response | null> =>
  (await refuseOutOfLevel(c, { courseSlug })) ?? (await refuseOutOfMaterial(c, { courseSlug }))

/** La feuille choisie, null pour un sujet libre ; une leçon hors de portée répond 404. */
async function lessonSource(c: AppContext, access: StudyRoomAccess, input: LessonKeys): Promise<StudyRoomLessonSource | null | Response> {
  const { course_slug: courseSlug, sheet: sheetKey, exercise_public_id: exercisePublicId } = input
  if ([courseSlug, sheetKey, exercisePublicId].every(isBlank)) return null
  const classrooms = await lessonClassrooms(access)
  if (classrooms.length === 0) return notFound(c)
  const refused = await refuseCourse(c, courseSlug)
  if (refused) return refused
  const query = new StudyRoomLessonSourceQuery()
  for (const classroom of classrooms) {
    const source = await query.call({ classroom, courseSlug, sheetKey, exercisePublicId, actor: c.var.actor })
    if (source) return source
  }
  return notFound(c)
}

/** « Depuis un cours » : le cours, puis la fiche. */
async function lessonStep(c: AppContext, access: StudyRoomAccess, courseSlug: string): Promise<Response> {
  const classrooms = await lessonClassrooms(access)
  if (classrooms.length === 0) return notFound(c)
  const { actor } = c.var
  const materials = actor?.isTeacher ? (await teacherScope(actor)).materials.map(({ slug }) => slug) : null
  const courses = await new StudyRoomActivityQuery().lessonCourses(classrooms, materials)
  const room = roomOf(access)
  if (isBlank(courseSlug)) return c.json<NewStudyRoomSessionModel>({ room, step: "course", courses })

  const course = courses.find(({ slug }) => slug === courseSlug)
  if (!course) return notFound(c)
  const refused = await refuseCourse(c, courseSlug)
  if (refused) return refused
  const { sheets } = await new PrepareSheetsQuery().call({ courseSlug, actor })
  return c.json<NewStudyRoomSessionModel>({
    room,
    step: "sheet",
    course,
    sheets: sheets
      .filter(({ exercises }) => exercises.length > 0)
      .map(({ domId, kind, number, title }) => ({ domId, kind: kind === "subject" ? "devoirs" : "interros", number, title })),
  })
}

type NewSession = Parameters<StudyRoomActivityRepository["schedule"]>[1]

/** Écrit la séance, puis met sa clôture en file ; si la tâche tarde ou se perd, toute lecture la rattrape (ADR-0153). */
async function schedule(c: AppContext, access: StudyRoomAccess, session: NewSession) {
  const saved = await inCurrentRoom(c, access, async () =>
    session.startsAt <= new Date() ? ("invalid" as const) : new StudyRoomActivityRepository().schedule(access, session),
  )
  if (saved === "not_found") return failure("forbidden")
  if (saved === "invalid") return failure("invalid")
  await enqueue(CLOSE_STUDY_ROOM_SESSION, { sessionId: saved.id }, { at: saved.ends_at })
  return success(saved)
}

const customQuestions = (rows: StudyRoomSessionInput["questions"]): StudyRoomQuestionRow[] =>
  rows
    .slice(0, ScheduleStudyRoomSession.MAX_QUESTIONS + 1)
    .map(({ type, prompt, details }) => ({ type: strip(type), prompt: strip(prompt), details: strip(details) }))

const rowModel = (session: StudyRoomSessionRow, state: StudyRoomSessionRowState = "none"): StudyRoomSessionRowModel => ({
  publicId: session.public_id,
  title: session.title,
  startsAt: session.starts_at.toISOString(),
  state,
})

/** La copie retenue d'un participant et le sujet pour la lire : jamais la correction, jamais la copie d'un autre. */
async function retainedCopy(sessionId: number, studentId: number): Promise<NonNullable<StudyRoomSessionModel["retained"]>["copy"]> {
  const [questions, copy] = [await frozenQuestions(sessionId), await receivedCopy({ sessionId, studentId })]
  if (!questions || !copy) return null
  const { answers } = copy
  return {
    questions: questions.map(({ key, prompt, options, choices, blankOptions }) => ({ key, prompt, options, choices, blankOptions })),
    answers,
  }
}

async function composeButton(session: StudyRoomSessionRow, studentId: number, now: Date): Promise<StudyRoomSessionModel["compose"]> {
  if (await receivedCopy({ sessionId: session.id, studentId })) return { kind: "resume" }
  if (now.getTime() - session.starts_at.getTime() <= LATE_MS) return { kind: "compose" }
  return { kind: "late", remaining: windowOf(session).remaining(now) }
}

const windowOf = ({ starts_at, ends_at }: StudyRoomSessionRow) => new StudyRoomWindow({ startsAt: starts_at, endsAt: ends_at })

/** Programmation et participation aux séances de révision (ADR-0153). */
export default (router: Router): void => {
  router.get(
    SESSIONS,
    open(),
    secret(),
    inStudyRoom(async (c, access) => {
      const query = new StudyRoomActivityQuery()
      const now = new Date()
      for (const session of await query.overdue(access, now)) await settleSession(session)
      const running = await query.running(access, now)
      const upcoming = await query.upcoming(access, now)
      const finished = await query.finished(access, now)
      const { actor, isStudent } = access
      const participations =
        isStudent && actor ? await query.participations(actor.userId, upcoming) : new Map<number, StudyRoomParticipationRow>()
      const stateOf = ({ id }: StudyRoomSessionRow): StudyRoomSessionRowState => {
        const participation = participations.get(id)
        if (!isStudent || participation?.removed_at) return "none"
        return participation ? "enrolled" : "open"
      }
      return c.json<StudyRoomSessionsModel>({
        room: await roomHeader(access),
        now: now.toISOString(),
        running: running.map(({ public_id, title, ends_at }) => ({ publicId: public_id, title, endsAt: ends_at.toISOString() })),
        upcoming: upcoming.map((session) => rowModel(session, stateOf(session))),
        finished: finished.map((session) => rowModel(session)),
      })
    }),
  )

  router.get(
    `${SESSIONS}/nouvelle`,
    open(),
    secret(),
    inStudyRoom(async (c, access) => {
      const input = readQuery(c, NewStudyRoomSessionQuery)
      const { course_slug: courseSlug, sheet, exercise_public_id: exercisePublicId } = input
      const isPicking = input.from === "lesson" || (!isBlank(courseSlug) && isBlank(sheet) && isBlank(exercisePublicId))
      if (isPicking) return lessonStep(c, access, courseSlug)
      const source = await lessonSource(c, access, input)
      if (source instanceof Response) return source
      return c.json<NewStudyRoomSessionModel>({
        room: roomOf(access),
        step: "form",
        canPickLesson: source === null && (await lessonClassrooms(access)).length > 0,
        source: source && {
          courseSlug: source.course.slug,
          sheet: source.sheet.domId,
          title: source.sheet.title,
          exercises: source.sheet.exercises.map(({ publicId, title }) => ({ publicId, title })),
        },
        values: {
          title: isBlank(input.title) ? (source?.sheet.title ?? "") : input.title,
          instructions: input.instructions,
          startsAt: input.starts_at,
          endsAt: input.ends_at,
          exercisePublicId,
        },
      })
    }),
  )

  router.post(
    SESSIONS,
    open(),
    secret(),
    inStudyRoom(async (c, access) => {
      const input = await readJson(c, StudyRoomSessionBody)
      const source = await lessonSource(c, access, input)
      if (source instanceof Response) return source
      const result = await new ScheduleStudyRoomSession({
        // L'accès à la salle est le droit d'y programmer ; il est relu sous le verrou.
        policy: () => true,
        sessions: ({ access: _, ...session }: NewSession & { access: StudyRoomAccess }) => schedule(c, access, session),
        clock: systemClock,
      }).call({
        access,
        title: strip(input.title),
        instructions: strip(input.instructions),
        source,
        startsAt: parseTime(input.starts_at),
        endsAt: parseTime(input.ends_at),
        questions: customQuestions(input.questions),
      })
      if (result.ok) return redirectTo(c, sessionPath(access, result.value))
      if (result.code === "forbidden") return notFound(c)
      return c.json({ flash: flashOf({ alert: t("classroom.study_room_sessions.invalid") }) }, 422)
    }),
  )

  router.get(
    SESSION,
    open(),
    secret(),
    inSession(async (c, access, found) => {
      const query = new StudyRoomActivityQuery()
      const session = await settleSession(found)
      const { actor, isStudent } = access
      const participation = isStudent && actor ? (await query.participations(actor.userId, [session])).get(session.id) : undefined
      const enrolled = participation !== undefined && participation.removed_at === null
      const now = new Date()
      const window = windowOf(session)
      const state = window.state(now)
      const retentionOver = StudyRoomRetention.isExpired(session.ends_at, now)
      const isKept = state === "closed" && !retentionOver
      const course = session.course_id === null ? undefined : await query.course(session.course_id)
      return c.json<StudyRoomSessionModel>({
        room: roomOf(access),
        publicId: session.public_id,
        title: session.title,
        instructions: session.instructions,
        state,
        startsAt: session.starts_at.toISOString(),
        endsAt: session.ends_at.toISOString(),
        untilStart: window.untilStart(now),
        lesson: course ? { name: course.name, exercisesCount: session.exercise_public_ids.length } : null,
        participation: participation ? (enrolled ? "joined" : "removed") : null,
        canJoin: isStudent && participation === undefined && state !== "closed",
        compose: enrolled && actor && state === "running" ? await composeButton(session, actor.userId, now) : null,
        resultsOpen: isKept && (participation === undefined || enrolled) && (await frozenQuestions(session.id)) !== null,
        retentionOver,
        retained:
          enrolled && actor && isKept
            ? { copy: await retainedCopy(session.id, actor.userId), railsDraftKey: railsDraftKey(session, actor) }
            : null,
        participants: access.announce
          ? (await query.participants(session.id)).map((student) => ({
              publicId: student.public_id,
              name: `${student.first_name} ${student.last_name}`,
            }))
          : [],
      })
    }),
  )

  router.post(
    `${SESSION}/participation`,
    open(),
    inSession(async (c, access, session) => {
      const { actor } = access
      if (!actor?.isStudent) return forbidden(c)
      const result = await inCurrentRoom(c, access, () =>
        new StudyRoomActivityRepository().join({ sessionId: session.id, studentId: actor.userId }),
      )
      if (result === "not_found") return notFound(c)
      if (!result.ok && result.code === "expired") return c.json({ error: "conflict" }, 409)
      return sendResult(c, result, () => redirectTo(c, sessionPath(access, session)))
    }),
  )

  router.delete(
    `${SESSION}/participants/:student_public_id`,
    open(),
    inSession(async (c, access, session) => {
      const { actor } = access
      if (!access.announce || !actor) return forbidden(c)
      const studentPublicId = c.req.param("student_public_id") ?? ""
      const result = await new StudyRoomActivityRepository().remove({ sessionId: session.id, studentPublicId, removedById: actor.userId })
      return sendResult(c, result, () => redirectTo(c, sessionPath(access, session)))
    }),
  )
}
