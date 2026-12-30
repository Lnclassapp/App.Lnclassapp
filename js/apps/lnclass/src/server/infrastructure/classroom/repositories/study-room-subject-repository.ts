import { db, jsonb, transaction } from "@lnclass/db"
import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import type {
  StudyRoomSubjectRepositoryPort,
  StudyRoomSubjectState,
} from "@lnclass/domain/classroom/ports/study-room-subject-repository-port"
import { StudyRoomSubjectBuilder } from "../queries/study-room-subject-builder.ts"
import { lockStudyRoomSession } from "./study-room-session-lock.ts"

/** Fige le sujet d'une séance sous le verrou de la séance ; une seule version par séance. */
export class StudyRoomSubjectRepository implements StudyRoomSubjectRepositoryPort {
  locked<T>({ sessionId }: { sessionId: number }, block: (state: StudyRoomSubjectState | null) => Promise<T>): Promise<T> {
    return transaction(async () => {
      const session = await lockStudyRoomSession(sessionId)
      if (!session) return block(null)
      const subject = await db()
        .selectFrom("study_room_subjects")
        .select("id")
        .where("study_room_session_id", "=", sessionId)
        .executeTakeFirst()
      return block({
        window: new StudyRoomWindow({ startsAt: session.starts_at, endsAt: session.ends_at }),
        frozen: subject !== undefined,
      })
    })
  }

  async freeze({ sessionId, at }: { sessionId: number; at: Date }): Promise<void> {
    const session = await db().selectFrom("study_room_sessions").selectAll().where("id", "=", sessionId).executeTakeFirstOrThrow()
    const { questions, corrections } = await new StudyRoomSubjectBuilder().call(session)
    const now = new Date()
    await db()
      .insertInto("study_room_subjects")
      .values({
        study_room_session_id: session.id,
        questions: jsonb(questions),
        corrections: jsonb(corrections),
        frozen_at: at,
        created_at: now,
        updated_at: now,
      })
      .execute()
  }
}
