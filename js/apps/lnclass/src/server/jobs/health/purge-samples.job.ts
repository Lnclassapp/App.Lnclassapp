import { log } from "#server/http/log.ts"
import { SampleStore } from "#server/infrastructure/health/sample-store.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Efface chaque nuit les mesures de santé de plus de 90 jours. */
export default defineJob({
  name: "health/purge_samples",
  cron: "45 5 * * *",
  async perform() {
    const rows = await new SampleStore().purge()
    // Zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("health_samples_purged", { rows })
    return rows
  },
})
