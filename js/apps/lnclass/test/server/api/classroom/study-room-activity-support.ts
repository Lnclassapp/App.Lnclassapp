import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { afterEach, beforeEach, expect, vi } from "vitest"
import type { StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import { t } from "#i18n/server.ts"
import privateStudyRooms from "#server/api/classroom/private-study-rooms.routes.ts"
import studyRoomInvitations from "#server/api/classroom/study-room-invitations.routes.ts"
import studyRoomLessonTargets from "#server/api/classroom/study-room-lesson-targets.routes.ts"
import studyRoomPosts from "#server/api/classroom/study-room-posts.routes.ts"
import studyRoomSessions from "#server/api/classroom/study-room-sessions.routes.ts"
import { StudyRoomAccess, StudyRoomAccessQuery } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import job from "#server/jobs/classroom/close-study-room-session.job.ts"
import { InlineQueue, setQueue } from "#server/jobs/runner.ts"
import { type Client, type Reply, type SignedInClient, visitor } from "../../../support/index.ts"
import { HOME, issue, JOIN, pilotClassroom, studentIn, teacherIn } from "./study-rooms-support.ts"

export const activityRoutes = [studyRoomSessions, studyRoomPosts, studyRoomLessonTargets, privateStudyRooms, studyRoomInvitations]

/** Une file neuve à chaque cas ; l'heure et les doublures sont rendues à la fin. */
export function withQueue(): { readonly scheduled: InlineQueue["scheduled"] } {
  let queue = new InlineQueue([job])
  beforeEach(() => {
    queue = new InlineQueue([job])
    setQueue(queue)
  })
  afterEach(() => {
    setQueue(null)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  return {
    get scheduled() {
      return queue.scheduled
    },
  }
}

type Room = { public_id: string }
export const sessionsOf = (kind: string, room: Room): string => `${HOME}/${kind}/${room.public_id}/seances`
export const recreOf = (kind: string, room: Room): string => `${HOME}/${kind}/${room.public_id}/recre`
/** L'adresse d'écran d'une route d'API. */
export const screenOf = (path: string): string => path.replace(/^\/api/, "")

/** Une classe pilote, deux élèves, un professeur, une salle privée de la première élève. */
export async function activity() {
  const classroom = await pilotClassroom()
  const [student, peer] = [await studentIn(classroom), await studentIn(classroom)]
  const teacher = await teacherIn(classroom)
  const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Salle du soir" })
  return { classroom, student, peer, teacher, room, seances: sessionsOf("classe", classroom), recre: recreOf("classe", classroom) }
}

/** Un enseignant invité, sans compte, entré dans la salle. */
export async function guestOf(owner: SignedInClient, room: Room): Promise<Client> {
  const code = await issue(owner, room, "teacher", "Professeur invité")
  const guest = visitor()
  await guest.post(JOIN, { code })
  return guest
}

export const inMinutes = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString().slice(0, 16)
export const customSession = (given: Record<string, unknown> = {}) => ({
  title: "Révision du soir",
  instructions: "Prends ton cahier",
  starts_at: inMinutes(10),
  ends_at: inMinutes(30),
  questions: { "0": { type: "true_false", prompt: "Une réponse réservée", details: "" } },
  ...given,
})

export const allSessions = () => db().selectFrom("study_room_sessions").selectAll().orderBy("id").execute()
export const allPosts = () => db().selectFrom("study_room_posts").selectAll().orderBy("id").execute()
export const allReports = () => db().selectFrom("study_room_reports").selectAll().orderBy("id").execute()
export const allMutes = () => db().selectFrom("study_room_mutes").selectAll().execute()
export function last<T>(rows: readonly T[]): T {
  const row = rows.at(-1)
  if (row === undefined) throw new Error("aucune ligne")
  return row
}

export async function publish(client: Client, path: string, given: Record<string, unknown> = {}) {
  const reply = await client.post(path, customSession(given))
  expect(reply.status).toBe(200)
  return last(await allSessions())
}
export const say = (client: Client, path: string, body: string, given: Record<string, unknown> = {}) =>
  client.post(path, { post_kind: "message", body, ...given })
export const recre = async (client: Client, path: string): Promise<StudyRoomPostsModel> =>
  (await client.get<StudyRoomPostsModel>(path)).json

type Feedback = "saved" | "reported" | "muted" | "invalid" | "closed" | "suspended" | "slow"
export const expectFeedback = (reply: Reply<unknown>, path: string, feedback: Feedback): void => {
  const kind = ["saved", "reported", "muted"].includes(feedback) ? "notice" : "alert"
  expect(reply.json).toEqual({
    redirect: screenOf(path),
    flash: { kind, message: t(`classroom.study_room_posts.feedback.${feedback}`) },
  })
}

type Fields = ConstructorParameters<typeof StudyRoomAccess>[0]
export const accessWith = ({ kind, room, actor, guest, moderator }: StudyRoomAccess, change: Partial<Fields>): StudyRoomAccess =>
  new StudyRoomAccess({ kind, room, actor, guest, moderator, ...change } as Fields)

/** Le premier calcul de l'accès est le vrai ; le second, sous le verrou de la salle, est transformé : les droits ont changé. */
export async function withSecondAccess<T>(
  change: (access: StudyRoomAccess) => StudyRoomAccess | null | Promise<StudyRoomAccess | null>,
  work: () => Promise<T>,
): Promise<T> {
  const real = StudyRoomAccessQuery.prototype.call
  let calls = 0
  const spy = vi.spyOn(StudyRoomAccessQuery.prototype, "call").mockImplementation(async function (this: StudyRoomAccessQuery, input) {
    calls += 1
    const access = await real.call(this, input)
    return calls === 1 || !access ? access : change(access)
  })
  try {
    const result = await work()
    expect(calls).toBe(2)
    return result
  } finally {
    spy.mockRestore()
  }
}
