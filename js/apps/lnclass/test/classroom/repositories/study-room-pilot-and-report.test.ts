import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { StudyRoomPilotRepository } from "#server/infrastructure/classroom/repositories/study-room-pilot-repository.ts"
import { StudyRoomReportRepository } from "#server/infrastructure/classroom/repositories/study-room-report-repository.ts"
import { at, classroomRow, countOf, createStudent } from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("cibles du pilote (ADR-0153)", () => {
  const repository = new StudyRoomPilotRepository()
  const scenario = (
    run: (classroomId: number, set: (enabled: boolean) => ReturnType<typeof repository.set>, actorId: number) => Promise<void>,
  ) =>
    inRollback(async () => {
      const classroom = await create("classrooms", { school_year: SchoolYear.current(toCalendarDate(new Date())) })
      const { id: actorId } = await create("users", { role: "team" })
      await run(classroom.id, (enabled) => repository.set({ scope: "classroom", key: classroom.public_id, enabled, actorId }), actorId)
    })

  it(
    "activer une classe l'écrit et le journalise",
    scenario(async (id, set, actorId) => {
      expect((await set(true)).ok).toBe(true)
      expect((await classroomRow(id)).study_room_pilot).toBe(true)
      const events = await db()
        .selectFrom("audit_events")
        .select(["action", "actor_id", "subject_type", "subject_id", "metadata"])
        .execute()
      expect(events).toEqual([
        { action: "study_room.pilot_changed", actor_id: actorId, subject_type: "Classroom", subject_id: id, metadata: { enabled: true } },
      ])
    }),
  )

  it(
    "redire la valeur en place réussit sans trace",
    scenario(async (id, set) => {
      expect((await set(false)).ok).toBe(true)
      expect((await classroomRow(id)).study_room_pilot).toBe(false)
      expect(await countOf("audit_events")).toBe(0)
    }),
  )

  it(
    "un niveau inconnu est introuvable",
    scenario(async (_id, _set, actorId) => {
      expect(await repository.set({ scope: "level", key: "inconnu", enabled: true, actorId })).toMatchObject({ code: "not_found" })
    }),
  )
})

describe("signalements", () => {
  const repository = new StudyRoomReportRepository()
  const scenario = (run: (postId: number, reporterId: number, authorId: number) => Promise<void>) =>
    inRollback(async () => {
      const classroom = await create("classrooms", { study_room_pilot: true })
      const [author, reporter] = [await createStudent(classroom), await createStudent(classroom)]
      const post = await create("study_room_posts", { classroom_id: classroom.id, author_id: author.id, kind: "message", body: "Bonjour" })
      await run(post.id, reporter.id, author.id)
    })

  it(
    "un seul signalement, même répété par le même élève",
    scenario(async (postId, reporterId) => {
      for (let time = 0; time < 2; time++) expect((await repository.report({ postId, reporterId })).ok).toBe(true)
      expect(await countOf("study_room_reports")).toBe(1)
    }),
  )

  it(
    "refuse un message masqué ou inconnu",
    scenario(async (postId, reporterId, authorId) => {
      await db().updateTable("study_room_posts").set({ hidden_at: at, hidden_by_id: authorId }).execute()
      for (const id of [postId, 0]) expect(await repository.report({ postId: id, reporterId })).toMatchObject({ code: "not_found" })
      expect(await countOf("study_room_reports")).toBe(0)
    }),
  )
})
