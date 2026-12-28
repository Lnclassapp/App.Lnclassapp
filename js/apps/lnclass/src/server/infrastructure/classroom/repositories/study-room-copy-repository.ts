import { db, jsonb, transaction } from "@lnclass/db"
import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import type { StudyRoomCopyRepositoryPort, StudyRoomCopyState } from "@lnclass/domain/classroom/ports/study-room-copy-repository-port"
import type { StudyRoomJson } from "@lnclass/domain/classroom/ports/study-room-results-repository-port"
import { lockStudyRoomSession, questionKeys } from "./study-room-session-lock.ts"

type Copy = { sessionId: number; studentId: number }

/** Copie d'un participant, écrite sous le verrou de la séance ; l'état est lu sous ce même verrou. */
export class StudyRoomCopyRepository implements StudyRoomCopyRepositoryPort {
  locked<T>({ sessionId, studentId }: Copy, block: (state: StudyRoomCopyState | null) => Promise<T>): Promise<T> {
    return transaction(async () => {
      const session = await lockStudyRoomSession(sessionId)
      const subject =
        session &&
        (await db().selectFrom("study_room_subjects").select("questions").where("study_room_session_id", "=", sessionId).executeTakeFirst())
      if (!subject) return block(null)

      const copy = await db()
        .selectFrom("study_room_copies")
        .select("revision")
        .where("study_room_session_id", "=", sessionId)
        .where("student_id", "=", studentId)
        .executeTakeFirst()
      const participation = await db()
        .selectFrom("study_room_participations")
        .select("removed_at")
        .where("study_room_session_id", "=", sessionId)
        .where("student_id", "=", studentId)
        .executeTakeFirst()
      return block({
        window: new StudyRoomWindow({ startsAt: session.starts_at, endsAt: session.ends_at }),
        participant: participation?.removed_at === null,
        closed: session.closed_at !== null,
        revision: copy?.revision ?? 0,
        questionKeys: questionKeys(subject.questions),
      })
    })
  }

  async store({
    sessionId,
    studentId,
    revision,
    answers,
    at,
  }: Copy & { revision: number; answers: StudyRoomJson; at: Date }): Promise<void> {
    const now = new Date()
    const values = { answers: jsonb(answers), revision, saved_at: at, updated_at: now }
    const { numUpdatedRows } = await db()
      .updateTable("study_room_copies")
      .set(values)
      .where("study_room_session_id", "=", sessionId)
      .where("student_id", "=", studentId)
      .executeTakeFirst()
    if (numUpdatedRows > 0n) return
    await db()
      .insertInto("study_room_copies")
      .values({ study_room_session_id: sessionId, student_id: studentId, ...values, created_at: now })
      .execute()
  }
}
