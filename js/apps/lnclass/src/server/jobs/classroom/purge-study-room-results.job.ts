import { PurgeStudyRoomResults } from "@lnclass/domain/classroom/use-cases/purge-study-room-results"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { StudyRoomPurgeRepository } from "#server/infrastructure/classroom/repositories/study-room-purge-repository.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Chaque nuit, supprime les copies, sujets figés, corrigés et notes des années scolaires révolues (ADR-0153). */
export default defineJob({
  name: "classroom/purge_study_room_results",
  cron: "15 4 * * *",
  async perform() {
    const result = await new PurgeStudyRoomResults({ results: new StudyRoomPurgeRepository(), clock: systemClock }).call()
    if (!result.ok) throw new Error(`Study room results purge failed: ${result.code}`)
    // Les nombres sont journalisés, zéro compris : une purge muette ne se distingue pas d'une purge qui ne tourne pas.
    const { copies, subjects, answerKeys, grades } = result.value
    log.info("study_room_results_purged", { copies, subjects, corrections: answerKeys, grades })
    return result.value
  },
})
