import { RequestBriefing } from "@lnclass/domain/crm/use-cases/request-briefing"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { defineJob } from "../runner.ts"

/** Ferme les générations restées « en attente » de toutes les écoles et efface leur audio, même si personne ne revient sur l'école. */
export default defineJob({
  name: "crm/fail_stale_generations",
  cron: "*/15 * * * *",
  async perform() {
    const before = new Date(systemClock.now().getTime() - RequestBriefing.STALE_AFTER_MS)
    const closed = await new GenerationRepository().failStale({ schoolId: null, kind: null, before })
    if (closed > 0) log.warn("crm_generations_stale", { closed })
  },
})
