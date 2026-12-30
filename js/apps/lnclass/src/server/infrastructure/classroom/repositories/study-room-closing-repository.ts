import { db, transaction } from "@lnclass/db"
import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import type {
  StudyRoomClosingRepositoryPort,
  StudyRoomClosingState,
  StudyRoomCompletion,
} from "@lnclass/domain/classroom/ports/study-room-closing-repository-port"
import { lockStudyRoomSession } from "./study-room-session-lock.ts"

/** Clôture d'une séance, sous le même verrou que l'écriture des copies ; les copies sont figées à l'échéance. */
export class StudyRoomClosingRepository implements StudyRoomClosingRepositoryPort {
  locked<T>({ sessionId }: { sessionId: number }, block: (state: StudyRoomClosingState | null) => Promise<T>): Promise<T> {
    return transaction(async () => {
      const session = await lockStudyRoomSession(sessionId)
      if (!session) return block(null)
      return block({
        window: new StudyRoomWindow({ startsAt: session.starts_at, endsAt: session.ends_at }),
        closed: session.closed_at !== null,
      })
    })
  }

  async close({ sessionId, at }: { sessionId: number; at: Date }): Promise<StudyRoomCompletion[]> {
    await db()
      .updateTable("study_room_copies")
      .set({ frozen_at: at })
      .where("study_room_session_id", "=", sessionId)
      .where("frozen_at", "is", null)
      .execute()
    await db().updateTable("study_room_sessions").set({ closed_at: at }).where("id", "=", sessionId).execute()
    return this.#completions(sessionId)
  }

  async #completions(sessionId: number): Promise<StudyRoomCompletion[]> {
    const session = await db()
      .selectFrom("study_room_sessions")
      .leftJoin("classrooms", "classrooms.id", "study_room_sessions.classroom_id")
      .select(["study_room_sessions.classroom_id", "classrooms.school_id"])
      .where("study_room_sessions.id", "=", sessionId)
      .executeTakeFirstOrThrow()
    const present = await db()
      .selectFrom("study_room_participations")
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where("study_room_session_id", "=", sessionId)
      .where("removed_at", "is", null)
      .executeTakeFirstOrThrow()
    const students = await db()
      .selectFrom("study_room_copies")
      .select("student_id")
      .distinct()
      .where("study_room_session_id", "=", sessionId)
      .execute()
    return students.map((row) => ({
      studentId: row.student_id,
      schoolId: session.school_id,
      classroomId: session.classroom_id,
      size: Math.max(Number(present.count), 1),
      kind: session.classroom_id === null ? "private" : "classroom",
    }))
  }
}
