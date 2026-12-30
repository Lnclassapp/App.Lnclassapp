import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudyRoomSubjectRepositoryPort } from "../ports/study-room-subject-repository-port.ts"

export type StudyRoomSubjectFreeze = { readonly frozenNow: boolean }

type Dependencies<Access> = { policy: (access: Access) => boolean; subjects: StudyRoomSubjectRepositoryPort; clock: Clock }

/** Fige le sujet d'une séance dès qu'elle commence (ADR-0153). */
export class FreezeStudyRoomSubject<Access> {
  readonly #deps: Dependencies<Access>

  constructor(deps: Dependencies<Access>) {
    this.#deps = deps
  }

  /**
   * Idempotent : la première lecture ou écriture à partir du début fige la version ; les suivantes la retrouvent telle quelle.
   * Refus : forbidden, not_found, unavailable (avant le début).
   */
  async call({ sessionId, access }: { sessionId: number; access: Access }): Promise<Result<StudyRoomSubjectFreeze>> {
    const { policy, subjects, clock } = this.#deps
    if (!policy(access)) return failure("forbidden")

    return subjects.locked({ sessionId }, async (state): Promise<Result<StudyRoomSubjectFreeze>> => {
      if (state === null) return failure("not_found")
      const at = clock.now()
      if (at < state.window.startsAt) return failure("unavailable")
      if (state.frozen) return success({ frozenNow: false })

      await subjects.freeze({ sessionId, at })
      return success({ frozenNow: true })
    })
  }
}
