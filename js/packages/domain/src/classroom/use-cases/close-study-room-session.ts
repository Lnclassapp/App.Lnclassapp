import { StudyRoomFact } from "../../analytics/entities/study-room-fact.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudyRoomClosingRepositoryPort, StudyRoomCompletion } from "../ports/study-room-closing-repository-port.ts"

export type StudyRoomClosing = { readonly closedNow: boolean }

type Dependencies = { sessions: StudyRoomClosingRepositoryPort; eventLog: EventLogPort; clock: Clock }

/** Clôt une séance échue ; la tâche planifiée et la lecture d'une séance échue appellent le même use case. */
export class CloseStudyRoomSession {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Idempotente : la tâche peut tourner en retard ou plusieurs fois. L'heure retenue est toujours l'échéance, pas l'heure d'exécution.
   * Refus : not_found, unavailable (avant l'échéance).
   */
  call({ sessionId }: { sessionId: number }): Promise<Result<StudyRoomClosing>> {
    const { sessions, clock } = this.#deps
    return sessions.locked({ sessionId }, async (state): Promise<Result<StudyRoomClosing>> => {
      if (state === null) return failure("not_found")
      const { endsAt } = state.window
      if (clock.now() < endsAt) return failure("unavailable")
      if (state.closed) return success({ closedNow: false })

      const completions = await sessions.close({ sessionId, at: endsAt })
      for (const completion of completions) await this.#record(sessionId, completion, endsAt)
      return success({ closedNow: true })
    })
  }

  /** Une ligne par séance et par élève (clé src:<séance>:<élève>) ; un échec du journal ne rouvre pas la clôture. */
  async #record(sessionId: number, completion: StudyRoomCompletion, at: Date): Promise<void> {
    const { studentId, schoolId, classroomId, kind, size } = completion
    await this.#deps.eventLog.record({
      event: StudyRoomFact.event({
        name: "study_room_session_completed",
        userId: studentId,
        schoolId,
        classroomId,
        kind,
        size,
        at,
        dedupKey: `src:${sessionId}:${studentId}`,
      }),
    })
  }
}
