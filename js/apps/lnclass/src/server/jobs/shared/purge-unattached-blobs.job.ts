import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import { defineJob } from "../runner.ts"

const GRACE_PERIOD_MS = 48 * 3_600_000

/** Supprime chaque jour les fichiers envoyés puis jamais rattachés depuis plus de 48 h (ADR-0047). */
export default defineJob({
  name: "shared/purge_unattached_blobs",
  cron: "0 3 * * *",
  perform: () => fileStore.purgeUnattached({ before: new Date(Date.now() - GRACE_PERIOD_MS) }),
})
