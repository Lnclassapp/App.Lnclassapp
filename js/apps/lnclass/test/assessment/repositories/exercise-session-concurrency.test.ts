import { transaction } from "@lnclass/db"
import { create, useTestDatabase } from "@lnclass/db/testing"
import type { ExerciseSession, NewExerciseSession } from "@lnclass/domain/assessment/entities/exercise-session"
import { afterAll, beforeAll, expect, test } from "vitest"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { count, exerciseWith, holding, sessionRow } from "./support.ts"

// Deux vraies connexions : rien n'est annulé à la fin d'un test, la base entière est jetée.
let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new ExerciseSessionRepository()
const AT = new Date("2026-09-25T10:00:00Z")
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function setup(status: "started" | "completed" = "started") {
  const student = await create("users")
  const exercise = await exerciseWith({}, 3)
  const session: NewExerciseSession = {
    studentId: student.id,
    exerciseId: exercise.id,
    status,
    questionCount: 3,
    answeredCount: 0,
    correctCount: 0,
    progressPercent: 0,
    scorePercent: status === "completed" ? 0 : null,
    kind: "standard",
    knowledgeGapId: null,
    classroomAssignmentId: null,
    startedAt: AT,
    completedAt: status === "completed" ? AT : null,
  }
  const questionIds = exercise.questions.map(({ id }) => id)
  const copy = questionIds.map((questionId) => ({
    questionId,
    selectedAnswerIds: [],
    responseText: null,
    correct: false,
    unanswered: true,
  }))
  return { student, exercise, session, questionIds, copy, pair: { studentId: student.id, exerciseId: exercise.id } }
}

async function opened(session: NewExerciseSession) {
  const started = await repository.start({ session })
  return { id: started.id, publicId: started.publicId }
}

test("deux ouvertures en même temps donnent une seule session", async () => {
  const { session, student } = await setup()
  const [first, second] = await Promise.all([repository.start({ session }), repository.start({ session })])

  expect(first.id).toBe(second.id)
  expect(await count("exercise_sessions", { student_id: student.id })).toBe(1)
})

test("la même question envoyée deux fois en même temps compte une fois ; deux questions s'additionnent", async () => {
  const { session, questionIds } = await setup()
  const { id, publicId } = await opened(session)
  const send = (questionId: number) =>
    repository.recordAttempt({ sessionId: id, questionId, selectedAnswerIds: [1], correct: true, at: AT })
  const [first, second, third] = questionIds as [number, number, number]

  expect((await Promise.all([send(first), send(first)])).toSorted()).toEqual(["duplicate", "recorded"])
  expect(await Promise.all([send(second), send(third)])).toEqual(["recorded", "recorded"])

  const session3 = await repository.findByPublicId({ publicId })
  expect([session3?.answeredCount, session3?.correctCount, session3?.progressPercent]).toEqual([3, 3, 100])
})

test("deux envois de la même copie passent l'un après l'autre : le second lit la copie déjà rendue", async () => {
  const { session, copy } = await setup()
  const { id, publicId } = await opened(session)
  const statuses: (string | undefined)[] = []
  const submit = () =>
    transaction(async () => {
      const locked = await repository.findByPublicId({ publicId, lock: true })
      statuses.push(locked?.status)
      if (locked?.status !== "started") return "refused"
      await repository.recordCopy({ sessionId: id, attempts: copy, at: AT })
      await pause(50)
      await repository.complete({ id, scorePercent: 0, at: AT })
      return "accepted"
    })

  expect((await Promise.all([submit(), submit()])).toSorted()).toEqual(["accepted", "refused"])
  expect(statuses).toEqual(["started", "completed"])
  expect(await count("question_attempts", { exercise_session_id: id })).toBe(3)
  expect((await repository.findByPublicId({ publicId }))?.answeredCount).toBe(3)
})

test("sans verrou de session, deux copies en même temps ne s'écrivent qu'une fois : l'index rend duplicate", async () => {
  const { session, copy } = await setup()
  const { id, publicId } = await opened(session)
  const first = await holding(() => repository.recordCopy({ sessionId: id, attempts: copy, at: AT }))
  const second = repository.recordCopy({ sessionId: id, attempts: copy, at: AT })
  await pause(50)
  first.release()
  await first.done

  expect(await second).toBe("duplicate")
  expect(await count("question_attempts", { exercise_session_id: id })).toBe(3)
  expect((await repository.findByPublicId({ publicId }))?.answeredCount).toBe(3)
})

test("la même copie hors ligne envoyée deux fois en même temps est rangée une seule fois", async () => {
  const { session, copy, student } = await setup("completed")
  const send = () =>
    transaction(() =>
      repository.recordOfflineCopy({ session, attempts: copy, clientCopyId: "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b", receivedAt: AT }),
    )
  const results = await Promise.all([send(), send()])

  expect(results.filter((it) => it === "duplicate")).toHaveLength(1)
  expect(await count("exercise_sessions", { student_id: student.id })).toBe(1)
  const saved = results.find((it) => it !== "duplicate")
  expect(await count("question_attempts", { exercise_session_id: (saved as ExerciseSession).id })).toBe(3)
})

test("dix ouvertures d'un indice en même temps donnent une seule mention", async () => {
  const { session, questionIds } = await setup()
  const { id, publicId } = await opened(session)
  const questionId = questionIds[0] as number
  const results = await Promise.all(Array.from({ length: 10 }, () => repository.recordHint({ sessionId: id, questionId })))

  expect(results.filter((it) => it === "recorded")).toHaveLength(1)
  expect((await repository.findByPublicId({ publicId }))?.hintedQuestionIds).toEqual([questionId])
})

test("lockRestartWindow : un autre envoi du même élève sur le même exercice attend ; un autre exercice, non", async () => {
  const { pair } = await setup()
  const other = await exerciseWith()
  const first = await holding(async () => {
    await repository.lockRestartWindow(pair)
    await sessionRow({ student_id: pair.studentId, exercise_id: pair.exerciseId, status: "completed", completed_at: AT })
  })
  let seen: Date[] | null = null
  const second = transaction(async () => {
    await repository.lockRestartWindow(pair)
    seen = await repository.recentCompletions(pair)
  })
  await transaction(() => repository.lockRestartWindow({ ...pair, exerciseId: other.id }))
  await pause(50)
  expect(seen).toBeNull()

  first.release()
  await Promise.all([first.done, second])
  expect(seen).toEqual([AT])
})

test("deux clôtures en même temps ouvrent une seule lacune", async () => {
  const { student, exercise } = await setup()
  const gaps = new KnowledgeGapRepository()
  const failed = await sessionRow({ student_id: student.id, exercise_id: exercise.id, status: "completed" })
  const open = () =>
    transaction(() =>
      gaps.open({ studentId: student.id, essentialId: exercise.essential_id as number, sourceSessionId: failed.id, at: AT }),
    )
  const [first, second] = await Promise.all([open(), open()])

  expect(first.id).toBe(second.id)
  expect(await count("knowledge_gaps", { student_id: student.id })).toBe(1)
})
