import { CloseStudyRoomSession } from "@lnclass/domain/classroom/use-cases/close-study-room-session"
import { FreezeStudyRoomSubject, type StudyRoomSubjectFreeze } from "@lnclass/domain/classroom/use-cases/freeze-study-room-subject"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { StudyRoomScreensQuery, type StudyRoomSessionRow } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { StudyRoomClosingRepository } from "#server/infrastructure/classroom/repositories/study-room-closing-repository.ts"
import { StudyRoomSubjectRepository } from "#server/infrastructure/classroom/repositories/study-room-subject-repository.ts"

/** Fige le sujet d'une séance commencée si la tâche ne l'a pas encore fait. Réservé à l'élève. */
export const freezeSubject = (access: StudyRoomAccess, session: { id: number }): Promise<Result<StudyRoomSubjectFreeze>> =>
  new FreezeStudyRoomSubject<StudyRoomAccess>({
    policy: ({ isStudent }) => isStudent,
    subjects: new StudyRoomSubjectRepository(),
    clock: systemClock,
  }).call({ sessionId: session.id, access })

export const closeStudyRoomSession = (sessionId: number) =>
  new CloseStudyRoomSession({
    sessions: new StudyRoomClosingRepository(),
    eventLog: new EventLogRepository(),
    clock: systemClock,
  }).call({ sessionId })

/** Clôt une séance échue que la tâche n'aurait pas encore close ; rend la séance à jour. */
export async function settleSession(session: StudyRoomSessionRow): Promise<StudyRoomSessionRow> {
  if (session.closed_at || new Date() < session.ends_at) return session
  await closeStudyRoomSession(session.id)
  return new StudyRoomScreensQuery().session(session.id).executeTakeFirstOrThrow()
}
