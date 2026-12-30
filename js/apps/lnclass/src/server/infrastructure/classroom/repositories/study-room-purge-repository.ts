import { db, transaction } from "@lnclass/db"
import type { StudyRoomPurgeCounts, StudyRoomPurgeRepositoryPort } from "@lnclass/domain/classroom/ports/study-room-purge-repository-port"

type SessionTable = "study_room_grades" | "study_room_answer_keys" | "study_room_copies" | "study_room_subjects"

/** Supprime copies, sujets figés, corrigés et notes des séances terminées avant une date ; les séances et leur Récré restent. */
export class StudyRoomPurgeRepository implements StudyRoomPurgeRepositoryPort {
  purgeBefore({ cutoff }: { cutoff: Date }): Promise<StudyRoomPurgeCounts> {
    const purge = async (table: SessionTable): Promise<number> => {
      const ended = db().selectFrom("study_room_sessions").select("id").where("ends_at", "<", cutoff)
      const { numDeletedRows } = await db().deleteFrom(table).where("study_room_session_id", "in", ended).executeTakeFirst()
      return Number(numDeletedRows)
    }
    return transaction(async () => ({
      grades: await purge("study_room_grades"),
      answerKeys: await purge("study_room_answer_keys"),
      copies: await purge("study_room_copies"),
      subjects: await purge("study_room_subjects"),
    }))
  }
}
