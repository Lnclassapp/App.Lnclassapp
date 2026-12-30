import { isDeepStrictEqual } from "node:util"
import { db, jsonb, type StudyRoomSessionsTable, transaction } from "@lnclass/db"
import type { StudyRoomViewer } from "@lnclass/domain/classroom/entities/study-room-viewer"
import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import type {
  StudyRoomCopyRow,
  StudyRoomGradeRow,
  StudyRoomJson,
  StudyRoomLoaded,
  StudyRoomParticipation,
  StudyRoomResultsRepositoryPort,
  StudyRoomResultsState,
} from "@lnclass/domain/classroom/ports/study-room-results-repository-port"
import type { Selectable } from "kysely"
import { lockStudyRoomSession, questionKeys } from "./study-room-session-lock.ts"

type SessionRow = Selectable<StudyRoomSessionsTable>
type Seen = { sessionId: number; viewer: StudyRoomViewer; targetStudentId?: number | null }

/** Le compte, ou l'invitation du professeur invité : jamais les deux (contrainte de la base). */
const authorOf = (viewer: StudyRoomViewer): { userId: number | null; invitationId: number | null } => ({
  userId: viewer.invitationId === null ? viewer.userId : null,
  invitationId: viewer.invitationId,
})

/** Les rendus d'une séance terminée ; corrigé et notes s'écrivent sous le verrou de la séance, celui de la clôture. */
export class StudyRoomResultsRepository implements StudyRoomResultsRepositoryPort {
  async state(seen: Seen): Promise<StudyRoomResultsState | null> {
    const session = await db().selectFrom("study_room_sessions").selectAll().where("id", "=", seen.sessionId).executeTakeFirst()
    return this.#state(session, seen)
  }

  locked<T>(seen: Seen, block: (state: StudyRoomResultsState | null) => Promise<T>): Promise<T> {
    return transaction(async () => block(await this.#state(await lockStudyRoomSession(seen.sessionId), seen)))
  }

  async load({ sessionId, corrections }: { sessionId: number; corrections: boolean }): Promise<StudyRoomLoaded> {
    const subject = await db()
      .selectFrom("study_room_subjects")
      .select(["questions", "corrections"])
      .where("study_room_session_id", "=", sessionId)
      .executeTakeFirstOrThrow()
    const key = await this.#answerKey(sessionId)
    return {
      questions: subject.questions as StudyRoomJson[],
      corrections: corrections ? (subject.corrections as Record<string, StudyRoomJson>) : {},
      copies: await this.#copies(sessionId),
      keyEntries: (key?.entries ?? {}) as Record<string, string>,
      grades: await this.#grades(sessionId),
    }
  }

  async publishKey(input: {
    sessionId: number
    entries: Readonly<Record<string, string>>
    viewer: StudyRoomViewer
    at: Date
  }): Promise<void> {
    const author = authorOf(input.viewer)
    const now = new Date()
    await db()
      .insertInto("study_room_answer_keys")
      .values({
        study_room_session_id: input.sessionId,
        entries: jsonb(input.entries),
        published_at: input.at,
        published_by_id: author.userId,
        published_by_invitation_id: author.invitationId,
        created_at: now,
        updated_at: now,
      })
      .execute()
  }

  async storeGrade(input: {
    sessionId: number
    studentId: number
    mark: number | null
    questionPoints: Readonly<Record<string, number>> | null
    comment: string | null
    viewer: StudyRoomViewer
  }): Promise<void> {
    const author = authorOf(input.viewer)
    const now = new Date()
    const written = { comment: input.comment, graded_by_id: author.userId, graded_by_invitation_id: author.invitationId }
    // Sans points soumis, seule l'appréciation s'écrit : la note déjà donnée reste.
    const points = input.questionPoints && { mark: input.mark, question_points: input.questionPoints }
    const stored = points ? { mark: points.mark, question_points: jsonb(points.question_points) } : {}
    const grade = await db()
      .selectFrom("study_room_grades")
      .select(["id", "mark", "question_points", "comment", "graded_by_id", "graded_by_invitation_id"])
      .where("study_room_session_id", "=", input.sessionId)
      .where("student_id", "=", input.studentId)
      .executeTakeFirst()
    if (!grade) {
      await db()
        .insertInto("study_room_grades")
        .values({
          study_room_session_id: input.sessionId,
          student_id: input.studentId,
          ...written,
          ...stored,
          created_at: now,
          updated_at: now,
        })
        .execute()
      return
    }
    const { id, ...current } = grade
    // Rien de changé : comme ActiveRecord, aucune écriture, updated_at compris.
    if (isDeepStrictEqual(current, { ...current, ...written, ...points })) return
    await db()
      .updateTable("study_room_grades")
      .set({ ...written, ...stored, updated_at: now })
      .where("id", "=", id)
      .execute()
  }

  async #state(session: SessionRow | undefined, { viewer, targetStudentId }: Seen): Promise<StudyRoomResultsState | null> {
    if (!session) return null
    const subject = await db()
      .selectFrom("study_room_subjects")
      .select("questions")
      .where("study_room_session_id", "=", session.id)
      .executeTakeFirst()
    return {
      window: new StudyRoomWindow({ startsAt: session.starts_at, endsAt: session.ends_at }),
      participation: await this.#participation(session.id, viewer.student ? viewer.userId : null),
      organizerId: session.organizer_id,
      organizerInvitationId: session.organizer_invitation_id,
      subject: subject !== undefined,
      automatic: session.course_id !== null,
      keyPublished: (await this.#answerKey(session.id)) !== undefined,
      targetEnrolled: (await this.#participation(session.id, targetStudentId ?? null)) === "enrolled",
      questionKeys: subject ? questionKeys(subject.questions) : [],
    }
  }

  async #participation(sessionId: number, studentId: number | null): Promise<StudyRoomParticipation> {
    if (studentId === null) return "none"
    const row = await db()
      .selectFrom("study_room_participations")
      .select("removed_at")
      .where("study_room_session_id", "=", sessionId)
      .where("student_id", "=", studentId)
      .executeTakeFirst()
    if (!row) return "none"
    return row.removed_at ? "removed" : "enrolled"
  }

  #answerKey(sessionId: number): Promise<{ entries: unknown } | undefined> {
    return db().selectFrom("study_room_answer_keys").select("entries").where("study_room_session_id", "=", sessionId).executeTakeFirst()
  }

  async #copies(sessionId: number): Promise<StudyRoomCopyRow[]> {
    const enrolled = db()
      .selectFrom("study_room_participations")
      .select("student_id")
      .where("study_room_session_id", "=", sessionId)
      .where("removed_at", "is", null)
    const rows = await db()
      .selectFrom("study_room_copies as copy")
      .innerJoin("users", "users.id", "copy.student_id")
      .select(["copy.student_id", "users.public_id", "users.first_name", "users.last_name", "copy.answers"])
      .where("copy.study_room_session_id", "=", sessionId)
      .where("copy.student_id", "in", enrolled)
      .orderBy("users.first_name")
      .orderBy("users.last_name")
      .orderBy("copy.id")
      .execute()
    return rows.map((row) => ({
      studentId: row.student_id,
      publicId: row.public_id,
      firstName: row.first_name,
      lastName: row.last_name,
      answers: row.answers as StudyRoomJson,
    }))
  }

  async #grades(sessionId: number): Promise<Map<number, StudyRoomGradeRow>> {
    const rows = await db()
      .selectFrom("study_room_grades")
      .select(["student_id", "mark", "question_points", "comment"])
      .where("study_room_session_id", "=", sessionId)
      .execute()
    return new Map(
      rows.map((row) => [
        row.student_id,
        { mark: row.mark, questionPoints: row.question_points as Record<string, number>, comment: row.comment },
      ]),
    )
  }
}
