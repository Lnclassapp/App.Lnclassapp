import { transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test } from "vitest"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { count, exerciseWith, one, sessionRow } from "./support.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new ExerciseSessionRepository()
const UUID = "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b"
const RECEIVED = new Date("2026-11-12T12:00:00Z")
const before = (seconds: number) => new Date(RECEIVED.getTime() - seconds * 1000)

async function setup() {
  const student = await create("users")
  const exercise = await exerciseWith({}, 2)
  const record = (publicId = "offline0000001") =>
    repository.recordOfflineCopy({
      session: {
        publicId,
        studentId: student.id,
        exerciseId: exercise.id,
        status: "completed",
        questionCount: 2,
        answeredCount: 2,
        correctCount: 1,
        progressPercent: 100,
        scorePercent: 50,
        kind: "standard",
        knowledgeGapId: null,
        classroomAssignmentId: null,
        startedAt: before(600),
        completedAt: before(60),
      },
      attempts: exercise.questions.map(({ id }, index) => ({
        questionId: id,
        selectedAnswerIds: [],
        responseText: "x",
        correct: index === 0,
        unanswered: false,
      })),
      clientCopyId: UUID,
      receivedAt: RECEIVED,
    })
  return { student, exercise, record }
}

test(
  "la copie est écrite terminée avec ses tentatives, son identifiant et l'heure de réception",
  inRollback(async () => {
    const { student, record } = await setup()
    const saved = await record()
    if (saved === "duplicate") throw new Error("la première copie n'est pas un rejeu")
    const id = saved.id

    expect([saved.status, saved.answeredCount, saved.correctCount, saved.progressPercent, saved.scorePercent]).toEqual([
      "completed",
      2,
      1,
      100,
      50,
    ])
    const attempts = await repository.attempts({ sessionId: id })
    expect(attempts.map((it) => [it.correct, it.answeredAt])).toEqual([
      [true, before(60)],
      [false, before(60)],
    ])
    const row = await one("exercise_sessions", id)
    expect([row.client_copy_id, row.received_at]).toEqual([UUID, RECEIVED])
    expect(await repository.findByClientCopyId({ studentId: student.id, clientCopyId: UUID })).toEqual(saved)
  }),
)

test(
  "un second envoi rend duplicate et n'écrit rien de plus, sans casser la transaction en cours",
  inRollback(async () => {
    const { student, record } = await setup()
    await record()

    await transaction(async () => {
      expect(await record("offline0000002")).toBe("duplicate")
      expect(await count("exercise_sessions", { student_id: student.id })).toBe(1)
      expect(await count("question_attempts")).toBe(2)
    })
  }),
)

test(
  "une violation d'unicité qui n'est pas un rejeu remonte",
  inRollback(async () => {
    const { student, exercise, record } = await setup()
    await sessionRow({ student_id: student.id, exercise_id: exercise.id, status: "completed", public_id: "offline0000001" })

    await expect(record()).rejects.toMatchObject({ code: "23505", constraint: "index_exercise_sessions_on_public_id" })
  }),
)

test(
  "findByClientCopyId : rien pour un autre élève",
  inRollback(async () => {
    const { record } = await setup()
    await record()

    expect(await repository.findByClientCopyId({ studentId: (await create("users")).id, clientCopyId: UUID })).toBeNull()
  }),
)
