import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { CloseStudyRoomSession } from "@lnclass/domain/classroom/use-cases/close-study-room-session"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeEach, describe, expect, vi } from "vitest"
import { inStudyRoom, roomHeader, STUDY_ROOM } from "#server/api/classroom/study-room-activity.ts"
import { settleSession } from "#server/api/classroom/study-room-lifecycle.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import job from "#server/jobs/classroom/close-study-room-session.job.ts"
import { InlineQueue, setQueue } from "#server/jobs/runner.ts"
import { clientFor, events, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  HOME,
  inHalfAnHour,
  membershipsOf,
  pilotClassroom,
  privateRoom,
  sessionEnding,
  studentIn,
  teacherIn,
  test,
  travelTo,
} from "./study-rooms-support.ts"

withDatabase()
testApp(
  (router: Router) =>
    void router.get(
      `${STUDY_ROOM}/essai`,
      open(),
      inStudyRoom(async (c, access) => c.json(await roomHeader(access))),
    ),
)

let queue: InlineQueue
let lines: string[]
beforeEach(() => {
  queue = new InlineQueue([job])
  setQueue(queue)
  lines = []
  captureLogs((line) => lines.push(line))
})
afterEach(() => {
  setQueue(null)
  captureLogs(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const after = (at: Date, ms: number): Date => new Date(at.getTime() + ms)
const MINUTE = 60_000
const closedAt = async (id: number) =>
  (await db().selectFrom("study_room_sessions").select("closed_at").where("id", "=", id).executeTakeFirstOrThrow()).closed_at

async function classSession() {
  const classroom = await pilotClassroom()
  const [student, peer, teacher] = [await studentIn(classroom), await studentIn(classroom), await teacherIn(classroom)]
  const ends = inHalfAnHour()
  const session = await sessionEnding(ends, { classroom_id: classroom.id, organizer_id: teacher.user.id, title: "Révision du soir" })
  return { classroom, student, peer, ends, session }
}

describe("l'entrée d'une salle", () => {
  test("visiteur vers la connexion, second facteur d'abord, 404 sans droit, sinon la salle et ses membres", async () => {
    const { classroom, owner, room } = await privateRoom()
    const path = (kind: string, id: string) => `${HOME}/${kind}/${id}/essai`
    const official = path("classe", classroom.public_id)
    expect(await visitor().get(official)).toMatchObject({ status: 401, json: { redirect: "/login" } })
    expect((await visitor().get(path("invite", room.public_id))).status).toBe(404)
    const pending = await clientFor(await create("users", { role: "team" }), { isVerified: false })
    expect((await pending.get(official)).json).toEqual({ redirect: "/identity/second-factor/enrollment/new" })
    expect((await (await studentIn()).get(official)).status).toBe(404)
    expect((await owner.get(path("autre", room.public_id))).status).toBe(404)

    const { json, headers } = await owner.get(official)
    expect(json).toEqual({ kind: "classe", publicId: classroom.public_id, name: classroom.name, members: 1 })
    expect([headers.get("Cache-Control"), headers.get("X-Robots-Tag")]).toEqual(["no-store", "noindex, nofollow"])
    await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: (await create("users")).id })
    expect((await owner.get(path("privees", room.public_id))).json).toMatchObject({ kind: "privees", members: 2 })
    expect(await membershipsOf(room)).toHaveLength(1)
  })
})

describe("la clôture d'une séance", () => {
  test("avant l'échéance, la tâche se replanifie et ne clôt rien", async () => {
    const { ends, session } = await classSession()
    travelTo(after(ends, -MINUTE))
    await job.perform({ sessionId: session.id })
    expect(queue.scheduled).toEqual([{ name: job.name, payload: { sessionId: session.id }, at: ends }])
    expect(await closedAt(session.id)).toBeNull()
  })

  test("replanification refusée par une file fermée : la tâche échoue, elle ne se perd pas en silence", async () => {
    const { ends, session } = await classSession()
    travelTo(after(ends, -MINUTE))
    setQueue(null)
    await expect(job.perform({ sessionId: session.id })).rejects.toThrow(`study room closing not queued: session_id=${session.id}`)
    expect(await closedAt(session.id)).toBeNull()
  })

  test("séance prolongée : la nouvelle échéance est relue en base", async () => {
    const { ends, session } = await classSession()
    const later = after(ends, 10 * MINUTE)
    await db().updateTable("study_room_sessions").set({ ends_at: later }).where("id", "=", session.id).execute()
    travelTo(after(ends, 1000))
    await job.perform({ sessionId: session.id })
    expect(queue.scheduled.map(({ at }) => at)).toEqual([later])
  })

  test("en retard ou rejouée, elle retient l'échéance", async () => {
    const { ends, session } = await classSession()
    travelTo(after(ends, 120 * MINUTE))
    for (let time = 0; time < 2; time++) await job.perform({ sessionId: session.id })
    expect([await closedAt(session.id), queue.scheduled]).toEqual([ends, []])
  })

  test("séance disparue : une ligne de journal, avec son seul numéro", async () => {
    const { session } = await classSession()
    await db().deleteFrom("study_room_sessions").where("id", "=", session.id).execute()
    await job.perform({ sessionId: session.id })
    // Supprimée entre l'essai et la replanification.
    vi.spyOn(CloseStudyRoomSession.prototype, "call").mockResolvedValue(failure("unavailable"))
    await job.perform({ sessionId: session.id })
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(JSON.parse(line)).toMatchObject({ level: "warn", session_id: session.id, reason: "not_found" })
    expect(queue.scheduled).toEqual([])
  })

  test("un refus imprévu se lève", async () => {
    vi.spyOn(CloseStudyRoomSession.prototype, "call").mockResolvedValue(failure("forbidden"))
    await expect(job.perform({ sessionId: 7 })).rejects.toThrow("study room closing failed: session_id=7 code=forbidden")
  })

  test("study_room_session_completed : une fois par élève qui a rendu une copie", async () => {
    const { classroom, student, peer, ends, session } = await classSession()
    for (const { user } of [student, peer])
      await create("study_room_participations", { study_room_session_id: session.id, student_id: user.id })
    await create("study_room_copies", {
      study_room_session_id: session.id,
      student_id: student.user.id,
      revision: 1,
      saved_at: after(ends, -5 * MINUTE),
    })
    travelTo(after(ends, MINUTE))
    for (let time = 0; time < 2; time++) await job.perform({ sessionId: session.id })
    expect(await events("study_room_session_completed")).toMatchObject([
      {
        user_id: student.user.id,
        role: "student",
        school_id: classroom.school_id,
        classroom_id: classroom.id,
        dedup_key: `src:${session.id}:${student.user.id}`,
        properties: { kind: "classroom", size: 2 },
        occurred_at: ends,
      },
    ])
  })

  test("salle privée : private, sans classe ; un participant retiré ne compte pas", async () => {
    const { owner, room } = await privateRoom()
    const ends = inHalfAnHour()
    const session = await sessionEnding(ends, { private_study_room_id: room.id, organizer_id: owner.user.id, title: "Privée" })
    const present = { study_room_session_id: session.id, student_id: owner.user.id }
    await create("study_room_participations", present)
    await create("study_room_participations", {
      study_room_session_id: session.id,
      student_id: (await create("users")).id,
      removed_at: new Date(),
    })
    await create("study_room_copies", { ...present, revision: 1, saved_at: after(ends, -5 * MINUTE) })
    travelTo(after(ends, MINUTE))
    await job.perform({ sessionId: session.id })
    expect(await events("study_room_session_completed")).toMatchObject([
      { classroom_id: null, school_id: null, properties: { kind: "private", size: 1 } },
    ])
  })

  test("lire une séance échue la clôt, sans fait d'usage si aucune copie n'est rendue", async () => {
    const { student, ends, session } = await classSession()
    await create("study_room_participations", { study_room_session_id: session.id, student_id: student.user.id })
    expect((await settleSession(session)).closed_at).toBeNull()
    travelTo(after(ends, MINUTE))
    expect((await settleSession(session)).closed_at).toEqual(ends)
    expect(await events("study_room_session_completed")).toEqual([])
  })
})
