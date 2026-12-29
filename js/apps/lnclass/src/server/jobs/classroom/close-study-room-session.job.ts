import { closeStudyRoomSession } from "#server/api/classroom/study-room-lifecycle.ts"
import { log } from "#server/http/log.ts"
import { StudyRoomScreensQuery } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { defineJob, enqueue } from "../runner.ts"

export const CLOSE_STUDY_ROOM_SESSION = "classroom/close_study_room_session"

const missing = (sessionId: number): void =>
  log.warn("study_room_session_not_found", { job: CLOSE_STUDY_ROOM_SESSION, session_id: sessionId, reason: "not_found" })

/** À l'échéance, fige les copies reçues. En retard ou rejouée, elle ne change pas l'heure retenue ; en avance, elle se replanifie. */
export default defineJob<{ sessionId: number }>({
  name: CLOSE_STUDY_ROOM_SESSION,
  async perform({ sessionId }) {
    const result = await closeStudyRoomSession(sessionId)
    if (result.ok) return
    if (result.code === "not_found") return missing(sessionId)
    if (result.code !== "unavailable") throw new Error(`study room closing failed: session_id=${sessionId} code=${result.code}`)
    const session = await new StudyRoomScreensQuery().session(sessionId).executeTakeFirst()
    if (!session) return missing(sessionId)
    if (!(await enqueue(CLOSE_STUDY_ROOM_SESSION, { sessionId }, { at: session.ends_at })))
      throw new Error(`study room closing not queued: session_id=${sessionId}`)
  },
})
