import { log } from "#server/http/log.ts"
import { QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"
import { defineJob } from "#server/jobs/runner.ts"

const RETENTION_MS = 48 * 3_600_000

/** Supprime chaque nuit les images envoyées puis jamais enregistrées, 48 h après leur envoi (ADR-0105 §4.7). */
export default defineJob({
  name: "assessment/purge_orphan_question_images",
  cron: "50 3 * * *",
  async perform() {
    const purged = await new QuestionImageStore().purgeOrphans({ before: new Date(Date.now() - RETENTION_MS) })
    // Zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("orphan_question_images_purged", { rows: purged })
    return purged
  },
})
