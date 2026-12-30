import { db, type ExerciseSessionsTable, isUniqueViolation, sql, transaction } from "@lnclass/db"
import {
  ExerciseSession,
  type NewExerciseSession,
  type SessionKind,
  type SessionStatus,
} from "@lnclass/domain/assessment/entities/exercise-session"
import { QuestionAttempt } from "@lnclass/domain/assessment/entities/question-attempt"
import { RestartPause } from "@lnclass/domain/assessment/entities/restart-pause"
import type { CopyAttempt, ExerciseSessionRepositoryPort } from "@lnclass/domain/assessment/ports/exercise-session-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import type { Insertable, Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

/** publicId : facultatif, tiré ici sinon. */
type UnsavedSession = NewExerciseSession & { readonly publicId?: string }
type StudentExercise = { studentId: number; exerciseId: number }

export class ExerciseSessionRepository implements ExerciseSessionRepositoryPort {
  async findByPublicId({ publicId, lock = false }: { publicId: string; lock?: boolean }): Promise<ExerciseSession | null> {
    const query = db().selectFrom("exercise_sessions").selectAll().where("public_id", "=", publicId).limit(1)
    const row = await (lock ? query.forUpdate() : query).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async startedFor({ studentId, exerciseId }: StudentExercise): Promise<ExerciseSession | null> {
    const row = await db()
      .selectFrom("exercise_sessions")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("exercise_id", "=", exerciseId)
      .where("status", "=", "started")
      .limit(1)
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /**
   * L'index partiel refuse une seconde session ouverte : on renvoie celle qui existe. Si la violation vient d'ailleurs (public_id
   * déjà pris) ou si la session concurrente n'est plus ouverte, l'erreur d'origine remonte, jamais un null pris pour une session.
   */
  async start({ session }: { session: UnsavedSession }): Promise<ExerciseSession> {
    try {
      // Point de sauvegarde : seule une violation d'index unique est traduite, sans casser la transaction du use case.
      return await transaction(
        () =>
          insertSession({
            public_id: session.publicId ?? newPublicId(),
            student_id: session.studentId,
            exercise_id: session.exerciseId,
            status: "started",
            question_count: session.questionCount,
            kind: session.kind,
            knowledge_gap_id: session.knowledgeGapId,
            classroom_assignment_id: session.classroomAssignmentId,
            started_at: session.startedAt,
          }),
        { requiresNew: true },
      )
    } catch (error) {
      const open = isUniqueViolation(error) ? await this.startedFor(session) : null
      if (!open) throw error
      return open
    }
  }

  async abandon({ id, at }: { id: number; at: Date }): Promise<true> {
    await db()
      .updateTable("exercise_sessions")
      .set({ status: "abandoned", updated_at: at })
      .where("id", "=", id)
      .where("status", "=", "started")
      .execute()
    return true
  }

  async recordAttempt(input: {
    sessionId: number
    questionId: number
    selectedAnswerIds: readonly number[]
    correct: boolean
    at: Date
    responseText?: string | null
  }): Promise<"recorded" | "duplicate"> {
    try {
      await transaction(
        () => insertAttempt(input.sessionId, { ...input, responseText: input.responseText ?? null, unanswered: false }, input.at),
        { requiresNew: true },
      )
    } catch (error) {
      if (isUniqueViolation(error)) return "duplicate"
      throw error
    }
    await addToCounters(input.sessionId, 1, input.correct ? 1 : 0, input.at)
    return "recorded"
  }

  /**
   * La copie entière, une tentative par question, et les compteurs de la session, dans un point de sauvegarde. Une copie commencée
   * question par question garde ses tentatives : seules les questions sans tentative s'écrivent.
   */
  async recordCopy(input: { sessionId: number; attempts: readonly CopyAttempt[]; at: Date }): Promise<"ok" | "duplicate"> {
    try {
      await transaction(
        async () => {
          const rows = await db()
            .selectFrom("question_attempts")
            .select("question_id")
            .where("exercise_session_id", "=", input.sessionId)
            .execute()
          const answered = new Set(rows.map((row) => row.question_id))
          const written = input.attempts.filter((attempt) => !answered.has(attempt.questionId))
          for (const attempt of written) await insertAttempt(input.sessionId, attempt, input.at)
          await addToCounters(input.sessionId, written.length, written.filter(({ correct }) => correct).length, input.at)
        },
        { requiresNew: true },
      )
      return "ok"
    } catch (error) {
      if (isUniqueViolation(error)) return "duplicate"
      throw error
    }
  }

  /**
   * La session terminée, ses tentatives, l'identifiant de copie et l'heure de réception, dans un point de sauvegarde. Une violation
   * d'unicité n'est un rejeu que si la copie existe déjà sous cet identifiant ; sinon (public_id pris) elle remonte.
   */
  async recordOfflineCopy(input: {
    session: UnsavedSession
    attempts: readonly CopyAttempt[]
    clientCopyId: string
    receivedAt: Date
  }): Promise<ExerciseSession | "duplicate"> {
    const { session, attempts, clientCopyId, receivedAt } = input
    const { completedAt } = session
    if (!completedAt) throw new Error("une copie hors ligne est rendue : completedAt est obligatoire")
    try {
      const copy = await transaction(
        async () => {
          const saved = await insertSession({
            public_id: session.publicId ?? newPublicId(),
            student_id: session.studentId,
            exercise_id: session.exerciseId,
            status: "completed",
            question_count: session.questionCount,
            answered_count: session.answeredCount,
            correct_count: session.correctCount,
            progress_percent: session.progressPercent,
            score_percent: session.scorePercent,
            kind: session.kind,
            knowledge_gap_id: session.knowledgeGapId,
            classroom_assignment_id: session.classroomAssignmentId,
            started_at: session.startedAt,
            completed_at: completedAt,
            client_copy_id: clientCopyId,
            received_at: receivedAt,
          })
          for (const attempt of attempts) await insertAttempt(saved.id, attempt, completedAt)
          return saved
        },
        { requiresNew: true },
      )
      requestHqPass("events")
      return copy
    } catch (error) {
      if (isUniqueViolation(error) && (await this.findByClientCopyId({ studentId: session.studentId, clientCopyId }))) return "duplicate"
      throw error
    }
  }

  /**
   * Verrou consultatif de transaction sur (élève, exercice) : un autre envoi attend, puis relit les copies terminées (la pause des
   * 3 copies). Aucune ligne n'est verrouillée. La clé est celle de Rails : les deux serveurs s'attendent.
   */
  async lockRestartWindow({ studentId, exerciseId }: StudentExercise): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`restart_window:${studentId}:${exerciseId}`}, 0))`.execute(db())
  }

  async findByClientCopyId({ studentId, clientCopyId }: { studentId: number; clientCopyId: string }): Promise<ExerciseSession | null> {
    const row = await db()
      .selectFrom("exercise_sessions")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("client_copy_id", "=", clientCopyId)
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Un seul UPDATE, qui verrouille la ligne de la session : dix ouvertures donnent une seule mention, même concurrentes. */
  async recordHint({ sessionId, questionId }: { sessionId: number; questionId: number }): Promise<"recorded" | "already_opened"> {
    const { numUpdatedRows } = await db()
      .updateTable("exercise_sessions")
      .set({ hinted_question_ids: sql<number[]>`array_append(hinted_question_ids, ${questionId}::bigint)` })
      .where("id", "=", sessionId)
      .where(sql<boolean>`NOT (${questionId}::bigint = ANY(hinted_question_ids))`)
      .executeTakeFirstOrThrow()
    return numUpdatedRows > 0 ? "recorded" : "already_opened"
  }

  async attempts({ sessionId }: { sessionId: number }): Promise<QuestionAttempt[]> {
    const rows = await db()
      .selectFrom("question_attempts")
      .selectAll()
      .where("exercise_session_id", "=", sessionId)
      .orderBy("answered_at")
      .orderBy("id")
      .execute()
    return rows.map(
      (row) =>
        new QuestionAttempt({
          sessionId: row.exercise_session_id,
          questionId: row.question_id,
          selectedAnswerIds: row.selected_answer_ids,
          correct: row.correct,
          answeredAt: row.answered_at,
          responseText: row.response_text,
          blankResponses: row.blank_responses,
          blankResults: row.blank_results,
          unanswered: row.unanswered,
        }),
    )
  }

  async recentCompletions({ studentId, exerciseId }: StudentExercise): Promise<Date[]> {
    const rows = await db()
      .selectFrom("exercise_sessions")
      .select("completed_at")
      .where("student_id", "=", studentId)
      .where("exercise_id", "=", exerciseId)
      .where("status", "=", "completed")
      .where("completed_at", "is not", null)
      .$narrowType<{ completed_at: Date }>()
      .orderBy("completed_at", "desc")
      .limit(RestartPause.STREAK)
      .execute()
    return rows.map((row) => row.completed_at)
  }

  /** Une seule requête : ROW_NUMBER() par exercice, on garde les « limit » premières fins. */
  async recentCompletionsByExercise(input: {
    studentId: number
    exerciseIds: readonly number[]
    limit?: number
  }): Promise<Map<number, Date[]>> {
    if (input.exerciseIds.length === 0) return new Map()

    const rows = await db()
      .selectFrom((eb) =>
        eb
          .selectFrom("exercise_sessions")
          .select(["exercise_id", "completed_at"])
          .select(sql<number>`ROW_NUMBER() OVER (PARTITION BY exercise_id ORDER BY completed_at DESC)`.as("rank"))
          .where("student_id", "=", input.studentId)
          .where("exercise_id", "in", input.exerciseIds)
          .where("status", "=", "completed")
          .where("completed_at", "is not", null)
          .$narrowType<{ completed_at: Date }>()
          .as("ranked"),
      )
      .select(["ranked.exercise_id", "ranked.completed_at"])
      .where("ranked.rank", "<=", input.limit ?? RestartPause.STREAK)
      .orderBy("ranked.exercise_id")
      .orderBy("ranked.completed_at", "desc")
      .execute()
    const completions = new Map<number, Date[]>()
    for (const row of rows) completions.set(row.exercise_id, [...(completions.get(row.exercise_id) ?? []), row.completed_at])
    return completions
  }

  async complete({ id, scorePercent, at }: { id: number; scorePercent: number; at: Date }): Promise<true> {
    const { numUpdatedRows } = await db()
      .updateTable("exercise_sessions")
      .set({ status: "completed", score_percent: scorePercent, completed_at: at, updated_at: at })
      .where("id", "=", id)
      .where("status", "=", "started")
      .executeTakeFirst()
    if (numUpdatedRows > 0n) requestHqPass("events")
    return true
  }
}

type NewSession = Omit<Insertable<ExerciseSessionsTable>, "created_at" | "updated_at">

async function insertSession(values: NewSession): Promise<ExerciseSession> {
  const now = new Date()
  const row = await db()
    .insertInto("exercise_sessions")
    .values({ ...values, created_at: now, updated_at: now })
    .returningAll()
    .executeTakeFirstOrThrow()
  return toEntity(row)
}

async function insertAttempt(sessionId: number, attempt: CopyAttempt, at: Date): Promise<void> {
  await db()
    .insertInto("question_attempts")
    .values({
      exercise_session_id: sessionId,
      question_id: attempt.questionId,
      selected_answer_ids: [...attempt.selectedAnswerIds],
      response_text: attempt.responseText,
      correct: attempt.correct,
      unanswered: attempt.unanswered,
      answered_at: at,
      blank_responses: [...(attempt.blankResponses ?? [])],
      blank_results: [...(attempt.blankResults ?? [])],
    })
    .execute()
}

/** Les compteurs sont tenus en SQL : deux envois en même temps s'additionnent au lieu de s'écraser. */
async function addToCounters(sessionId: number, answered: number, correct: number, at: Date): Promise<void> {
  await db()
    .updateTable("exercise_sessions")
    .set({
      answered_count: sql<number>`answered_count + ${answered}::integer`,
      correct_count: sql<number>`correct_count + ${correct}::integer`,
      progress_percent: sql<number>`LEAST(100, ((answered_count + ${answered}::integer) * 100) / NULLIF(question_count, 0))`,
      updated_at: at,
    })
    .where("id", "=", sessionId)
    .execute()
}

const toEntity = (row: Selectable<ExerciseSessionsTable>): ExerciseSession =>
  new ExerciseSession({
    id: row.id,
    publicId: row.public_id,
    studentId: row.student_id,
    exerciseId: row.exercise_id,
    status: row.status as SessionStatus,
    questionCount: row.question_count,
    answeredCount: row.answered_count,
    correctCount: row.correct_count,
    progressPercent: row.progress_percent,
    scorePercent: row.score_percent,
    kind: row.kind as SessionKind,
    knowledgeGapId: row.knowledge_gap_id,
    classroomAssignmentId: row.classroom_assignment_id,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    hintedQuestionIds: row.hinted_question_ids,
  })
