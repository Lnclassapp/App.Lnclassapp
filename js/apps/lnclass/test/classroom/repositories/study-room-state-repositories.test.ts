import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { StudyRoomCopyRepository } from "#server/infrastructure/classroom/repositories/study-room-copy-repository.ts"
import { StudyRoomSubjectRepository } from "#server/infrastructure/classroom/repositories/study-room-subject-repository.ts"
import { at, createStudent } from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("états d'une séance (ADR-0153)", () => {
  const subjects = new StudyRoomSubjectRepository()
  const copies = new StudyRoomCopyRepository()
  const scenario = (run: (sessionId: number, studentId: number) => Promise<void>) =>
    inRollback(async () => {
      const classroom = await create("classrooms", { study_room_pilot: true })
      const session = await create("study_room_sessions", {
        classroom_id: classroom.id,
        custom_questions: JSON.stringify([{ type: "written", prompt: "Explique", details: "" }]),
      })
      await run(session.id, (await createStudent(classroom)).id)
    })
  const isNone = async (state: unknown) => state === null

  it(
    "aucun sujet pour une séance inconnue, un sujet non figé pour une séance connue",
    scenario(async (sessionId) => {
      expect(await subjects.locked({ sessionId: 0 }, isNone)).toBe(true)
      expect(await subjects.locked({ sessionId }, async (state) => state?.frozen)).toBe(false)
    }),
  )

  it(
    "aucune copie pour une séance inconnue ou sans sujet figé",
    scenario(async (sessionId, studentId) => {
      expect(await copies.locked({ sessionId: 0, studentId }, isNone)).toBe(true)
      expect(await copies.locked({ sessionId, studentId }, isNone)).toBe(true)
    }),
  )

  it(
    "une première copie se lit à la révision 0, les suivantes à la leur",
    scenario(async (sessionId, studentId) => {
      const revision = () => copies.locked({ sessionId, studentId }, async (state) => state?.revision)
      await subjects.freeze({ sessionId, at })
      expect(await subjects.locked({ sessionId }, async (state) => state?.frozen)).toBe(true)
      expect(await revision()).toBe(0)
      await copies.store({ sessionId, studentId, revision: 2, answers: { q1: "x" }, at })
      expect(await revision()).toBe(2)
      await copies.store({ sessionId, studentId, revision: 3, answers: { q1: "y" }, at })
      expect(await revision()).toBe(3)
      const stored = await db().selectFrom("study_room_copies").select(["answers", "saved_at"]).execute()
      expect(stored).toEqual([{ answers: { q1: "y" }, saved_at: at }])
    }),
  )
})
