import { log } from "#server/http/log.ts"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Le délai des fichiers jamais rattachés : une modale peut rester ouverte longtemps. */
const GRACE_PERIOD_MS = 48 * 3_600_000

/** Supprime chaque nuit les images d'article envoyées puis jamais enregistrées depuis plus de 48 h, fichier compris (ADR-0074). */
export default defineJob({
  name: "communication/purge_orphan_article_images",
  cron: "30 3 * * *",
  async perform() {
    const purged = await new ArticleImageStore().purgeOrphans({ before: new Date(Date.now() - GRACE_PERIOD_MS) })
    // Zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    log.info("orphan_article_images_purged", { rows: purged })
    return purged
  },
})
