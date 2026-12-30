import { db, type StudyRoomSessionsTable } from "@lnclass/db"
import type { Selectable } from "kysely"

/** Le verrou d'une séance (FOR UPDATE), à prendre dans une transaction : sujet, copies, clôture et notes passent l'un après l'autre. */
export const lockStudyRoomSession = (sessionId: number): Promise<Selectable<StudyRoomSessionsTable> | undefined> =>
  db().selectFrom("study_room_sessions").selectAll().where("id", "=", sessionId).forUpdate().executeTakeFirst()

/** Les clés des questions d'un sujet figé (jsonb écrit par StudyRoomSubjectRepository). */
export const questionKeys = (questions: unknown): string[] => (questions as { key: string }[]).map((question) => question.key)
