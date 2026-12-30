import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import { StudyRoomRetention } from "../entities/study-room-retention.ts"
import type { StudyRoomPurgeCounts, StudyRoomPurgeRepositoryPort } from "../ports/study-room-purge-repository-port.ts"

/** Supprime les copies, sujets, corrigés et notes des séances terminées avant cette année scolaire (ADR-0153). */
export class PurgeStudyRoomResults {
  readonly #deps: { results: StudyRoomPurgeRepositoryPort; clock: Clock }

  constructor(deps: { results: StudyRoomPurgeRepositoryPort; clock: Clock }) {
    this.#deps = deps
  }

  async call(): Promise<Result<StudyRoomPurgeCounts>> {
    const { results, clock } = this.#deps
    return success(await results.purgeBefore({ cutoff: StudyRoomRetention.cutoff(clock.now()) }))
  }
}
