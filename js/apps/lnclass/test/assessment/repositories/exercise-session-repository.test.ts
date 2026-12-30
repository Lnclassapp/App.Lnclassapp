import { db, sql, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { ExerciseSession, type NewExerciseSession } from "@lnclass/domain/assessment/entities/exercise-session"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { count, exerciseWith, gapRow, minutesBefore, sessionRow } from "./support.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new ExerciseSessionRepository()
const AT = new Date("2026-09-25T10:00:00Z")
const later = (seconds: number) => new Date(AT.getTime() + seconds * 1000)

async function setup() {
  const student = await create("users")
  const exercise = await exerciseWith({}, 3)
  const session: NewExerciseSession = {
    studentId: student.id,
    exerciseId: exercise.id,
    status: "started",
    questionCount: 3,
    answeredCount: 0,
    correctCount: 0,
    progressPercent: 0,
    scorePercent: null,
    kind: "standard",
    knowledgeGapId: null,
    classroomAssignmentId: null,
    startedAt: AT,
    completedAt: null,
  }
  const [first, second, third] = exercise.questions.map(({ id }) => id) as [number, number, number]
  return { student, exercise, session, first, second, third, pair: { studentId: student.id, exerciseId: exercise.id } }
}

const opened = async (session: NewExerciseSession) => {
  const started = await repository.start({ session })
  return { started, id: started.id, publicId: started.publicId }
}
const blank = (questionId: number) => ({ questionId, selectedAnswerIds: [], responseText: null, correct: false, unanswered: true })
const reload = async (publicId: string) => {
  const session = await repository.findByPublicId({ publicId })
  if (!session) throw new Error("session perdue")
  return session
}
const counters = async (publicId: string) => {
  const { answeredCount, correctCount, progressPercent } = await reload(publicId)
  return [answeredCount, correctCount, progressPercent]
}

describe("ouvrir", () => {
  test(
    "ouvre une session, la retrouve par public_id, avec ou sans verrou, et comme session ouverte",
    inRollback(async () => {
      const { session, pair } = await setup()
      const { started, publicId } = await opened(session)

      expect(started).toBeInstanceOf(ExerciseSession)
      expect([started.status, started.questionCount, started.startedAt, publicId.length]).toEqual(["started", 3, AT, 14])
      expect(started.hintedQuestionIds).toEqual([])
      expect(await repository.findByPublicId({ publicId })).toEqual(started)
      expect(await transaction(() => repository.findByPublicId({ publicId, lock: true }))).toEqual(started)
      expect(await repository.startedFor(pair)).toEqual(started)
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
    }),
  )

  test(
    "une seconde ouverture renvoie la session déjà ouverte, sans casser la transaction en cours",
    inRollback(async () => {
      const { session, student } = await setup()
      await transaction(async () => {
        const first = await repository.start({ session })
        expect((await repository.start({ session })).id).toBe(first.id)
        expect(await count("exercise_sessions", { student_id: student.id })).toBe(1)
      })
    }),
  )

  test(
    "une violation d'unicité sans session ouverte remonte au lieu de renvoyer null",
    inRollback(async () => {
      const { session, exercise } = await setup()
      const other = await create("users")
      const taken = await sessionRow({ student_id: other.id, exercise_id: exercise.id })

      await expect(repository.start({ session: { ...session, publicId: taken.public_id } })).rejects.toMatchObject({
        code: "23505",
        constraint: "index_exercise_sessions_on_public_id",
      })
    }),
  )

  test(
    "abandonne une session ouverte, jamais une session rendue",
    inRollback(async () => {
      const { session } = await setup()
      const { id, publicId } = await opened(session)
      expect(await repository.abandon({ id, at: AT })).toBe(true)
      expect((await reload(publicId)).status).toBe("abandoned")

      const next = await opened(session)
      await repository.complete({ id: next.id, scorePercent: 50, at: AT })
      await repository.abandon({ id: next.id, at: AT })
      expect((await reload(next.publicId)).status).toBe("completed")
    }),
  )

  test(
    "clôture une session ouverte avec son score, une seule fois",
    inRollback(async () => {
      const { session, pair } = await setup()
      const { id, publicId } = await opened(session)

      expect(await repository.complete({ id, scorePercent: 80, at: AT })).toBe(true)
      await repository.complete({ id, scorePercent: 10, at: later(1) })

      const completed = await reload(publicId)
      expect([completed.status, completed.scorePercent, completed.completedAt]).toEqual(["completed", 80, AT])
      expect(await repository.startedFor(pair)).toBeNull()
    }),
  )
})

describe("recordCopy", () => {
  test(
    "écrit toute la copie d'un coup, avec la marque unanswered, et tient les compteurs",
    inRollback(async () => {
      const { session, first, second, third } = await setup()
      const { id, publicId } = await opened(session)
      const attempts = [
        { questionId: first, selectedAnswerIds: [1], responseText: null, correct: true, unanswered: false },
        { questionId: second, selectedAnswerIds: [], responseText: "-3,5", correct: false, unanswered: false },
        blank(third),
      ]

      expect(await repository.recordCopy({ sessionId: id, attempts, at: AT })).toBe("ok")

      expect(await counters(publicId)).toEqual([3, 1, 100])
      const written = await repository.attempts({ sessionId: id })
      expect(written.map((it) => [it.selectedAnswerIds, it.responseText, it.correct, it.unanswered])).toEqual([
        [[1], null, true, false],
        [[], "-3,5", false, false],
        [[], null, false, true],
      ])
      expect(written.map((it) => it.answeredAt)).toEqual([AT, AT, AT])
    }),
  )

  test(
    "une question sans réponse ni marque unanswered est refusée par la base, compteurs intacts",
    inRollback(async () => {
      const { session, first, second } = await setup()
      const { id, publicId } = await opened(session)
      const attempts = [blank(second), { ...blank(first), unanswered: false }]

      await expect(repository.recordCopy({ sessionId: id, attempts, at: AT })).rejects.toMatchObject({ code: "23514" })
      expect(await count("question_attempts", { exercise_session_id: id })).toBe(0)
      expect(await counters(publicId)).toEqual([0, 0, 0])
    }),
  )

  test(
    "une seconde copie n'écrit rien de plus, compteurs compris",
    inRollback(async () => {
      const { session, first, second, third } = await setup()
      const { id, publicId } = await opened(session)
      const attempts = [first, second, third].map(blank)
      await repository.recordCopy({ sessionId: id, attempts, at: AT })

      expect(await repository.recordCopy({ sessionId: id, attempts, at: later(1) })).toBe("ok")
      expect(await count("question_attempts", { exercise_session_id: id })).toBe(3)
      expect(await counters(publicId)).toEqual([3, 0, 100])
    }),
  )

  test(
    "deux tentatives de la même question dans une copie rendent duplicate, rien n'est écrit",
    inRollback(async () => {
      const { session, first } = await setup()
      const { id, publicId } = await opened(session)

      expect(await repository.recordCopy({ sessionId: id, attempts: [blank(first), blank(first)], at: AT })).toBe("duplicate")
      expect(await count("question_attempts", { exercise_session_id: id })).toBe(0)
      expect(await counters(publicId)).toEqual([0, 0, 0])
    }),
  )

  test(
    "une tentative déjà en base est gardée, les autres questions s'écrivent, les compteurs s'additionnent",
    inRollback(async () => {
      const { session, first, second, third } = await setup()
      const { id, publicId } = await opened(session)
      await repository.recordAttempt({ sessionId: id, questionId: first, selectedAnswerIds: [1], correct: true, at: AT })

      expect(await repository.recordCopy({ sessionId: id, attempts: [first, second, third].map(blank), at: later(1) })).toBe("ok")

      expect(await counters(publicId)).toEqual([3, 1, 100])
      const written = await repository.attempts({ sessionId: id })
      expect(written.map((it) => [it.questionId, it.correct, it.unanswered])).toEqual([
        [first, true, false],
        [second, false, true],
        [third, false, true],
      ])
    }),
  )

  test(
    "écrit la réponse et le verdict de chaque case, et les rend dans attempts",
    inRollback(async () => {
      const { session, first, second, third } = await setup()
      const { id } = await opened(session)
      const boxes = { ...blank(first), unanswered: false, responseText: "3 ; 5", blankResponses: ["3", "a,b"], blankResults: [true, false] }

      expect(await repository.recordCopy({ sessionId: id, attempts: [boxes, blank(second), blank(third)], at: AT })).toBe("ok")

      const [boxed, plain] = await repository.attempts({ sessionId: id })
      expect([boxed?.blankResponses, boxed?.blankResults]).toEqual([
        ["3", "a,b"],
        [true, false],
      ])
      expect([plain?.blankResponses, plain?.blankResults]).toEqual([[], []])
    }),
  )
})

describe("recordAttempt et recordHint", () => {
  test(
    "enregistre chaque tentative une fois et tient les compteurs",
    inRollback(async () => {
      const { session, first, second } = await setup()
      const { id, publicId } = await opened(session)
      const attempt = (questionId: number, selected: number, correct: boolean, at: Date) =>
        repository.recordAttempt({ sessionId: id, questionId, selectedAnswerIds: [selected], correct, at })

      expect(await attempt(first, 1, true, AT)).toBe("recorded")
      expect(await attempt(second, 2, false, later(1))).toBe("recorded")
      expect(await attempt(second, 1, true, later(2))).toBe("duplicate")

      expect(await counters(publicId)).toEqual([2, 1, 66])
      expect((await repository.attempts({ sessionId: id })).map((it) => [it.questionId, it.selectedAnswerIds, it.correct])).toEqual([
        [first, [1], true],
        [second, [2], false],
      ])
    }),
  )

  test(
    "enregistre une réponse saisie, sans proposition, et la relit ; sans réponse du tout, la base refuse",
    inRollback(async () => {
      const { session, first, second } = await setup()
      const { id } = await opened(session)
      const attempt = { sessionId: id, selectedAnswerIds: [], correct: true, at: AT }

      expect(await repository.recordAttempt({ ...attempt, questionId: first, responseText: "-3,5" })).toBe("recorded")
      expect((await repository.attempts({ sessionId: id })).map((it) => [it.selectedAnswerIds, it.responseText])).toEqual([[[], "-3,5"]])
      await expect(repository.recordAttempt({ ...attempt, questionId: second })).rejects.toMatchObject({ code: "23514" })
    }),
  )

  test(
    "recordHint ajoute la question une seule fois, même ouverte plusieurs fois",
    inRollback(async () => {
      const { session, first, second } = await setup()
      const { id, publicId } = await opened(session)

      const answers = []
      for (const questionId of [first, first, first, second]) answers.push(await repository.recordHint({ sessionId: id, questionId }))

      expect(answers).toEqual(["recorded", "already_opened", "already_opened", "recorded"])
      expect((await reload(publicId)).hintedQuestionIds).toEqual([first, second])
    }),
  )

  test(
    "un indice ouvert ne s'ajoute pas à la copie d'une autre élève",
    inRollback(async () => {
      const { session, first } = await setup()
      const mine = await opened(session)
      const other = await sessionRow({ student_id: (await create("users")).id, exercise_id: session.exerciseId })
      await repository.recordHint({ sessionId: mine.id, questionId: first })
      expect((await reload(other.public_id)).hintedQuestionIds).toEqual([])
    }),
  )
})

describe("recentCompletions", () => {
  const completed = (pair: { studentId: number; exerciseId: number }, minutes: number, attributes = {}) =>
    sessionRow({
      student_id: pair.studentId,
      exercise_id: pair.exerciseId,
      status: "completed",
      completed_at: minutesBefore(AT, minutes),
      ...attributes,
    })
  const ago = (...minutes: number[]) => minutes.map((it) => minutesBefore(AT, it))

  test(
    "aucune copie terminée : une liste vide ; puis les 3 dernières fins, de la plus récente à la plus ancienne",
    inRollback(async () => {
      const { pair } = await setup()
      expect(await repository.recentCompletions(pair)).toEqual([])

      for (const minutes of [50, 40, 30, 20, 10]) await completed(pair, minutes)
      expect(await repository.recentCompletions(pair)).toEqual(ago(10, 20, 30))
    }),
  )

  test(
    "ni les copies abandonnées ou en cours, ni un autre exercice, ni un autre élève",
    inRollback(async () => {
      const { pair } = await setup()
      await completed(pair, 0)
      await completed(pair, 3, { status: "abandoned" })
      await sessionRow({ student_id: pair.studentId, exercise_id: pair.exerciseId })
      await completed({ ...pair, exerciseId: (await exerciseWith()).id }, 1)
      await completed({ ...pair, studentId: (await create("users")).id }, 2)

      expect(await repository.recentCompletions(pair)).toEqual([AT])
    }),
  )

  test(
    "toutes sortes de copies comptent (libre, devoir, remédiation)",
    inRollback(async () => {
      const { pair, exercise } = await setup()
      const gap = await gapRow(pair.studentId, exercise.essential_id as number)
      const assignment = await create("classroom_assignments", { assignable_type: "Exercise", assignable_id: exercise.id })
      await completed(pair, 20)
      await completed(pair, 10, { knowledge_gap_id: gap.id, kind: "remediation" })
      await completed(pair, 5, { classroom_assignment_id: assignment.id })

      expect(await repository.recentCompletions(pair)).toEqual(ago(5, 10, 20))
    }),
  )

  test(
    "par exercice : les 3 dernières fins de chacun, sans copie abandonnée ni autre élève ; la limite se choisit",
    inRollback(async () => {
      const { pair } = await setup()
      const other = { ...pair, exerciseId: (await exerciseWith()).id }
      const silent = await exerciseWith()
      for (const minutes of [40, 30, 20, 10]) await completed(pair, minutes)
      await completed(other, 0)
      await completed(other, 1, { status: "abandoned" })
      await completed({ ...pair, studentId: (await create("users")).id }, 2)
      const input = { studentId: pair.studentId, exerciseIds: [pair.exerciseId, other.exerciseId, silent.id] }

      expect(await repository.recentCompletionsByExercise(input)).toEqual(
        new Map([
          [pair.exerciseId, ago(10, 20, 30)],
          [other.exerciseId, [AT]],
        ]),
      )
      expect((await repository.recentCompletionsByExercise({ ...input, limit: 1 })).get(pair.exerciseId)).toEqual(ago(10))
      expect(await repository.recentCompletionsByExercise({ studentId: pair.studentId, exerciseIds: [] })).toEqual(new Map())
    }),
  )
})

test(
  "S2 : lockRestartWindow prend un verrou de transaction propre à (élève, exercice), repris sans attendre",
  inRollback(async () => {
    const { pair } = await setup()
    const held = async () => {
      const query = sql<{ total: number }>`SELECT count(*) AS total FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()`
      return (await query.execute(db())).rows[0]?.total
    }

    await transaction(async () => {
      expect(await held()).toBe(0)
      await repository.lockRestartWindow(pair)
      expect(await held()).toBe(1)
      await repository.lockRestartWindow(pair)
      expect(await held()).toBe(1)
      await repository.lockRestartWindow({ ...pair, exerciseId: pair.exerciseId + 1 })
      expect(await held()).toBe(2)
    })
  }),
)
