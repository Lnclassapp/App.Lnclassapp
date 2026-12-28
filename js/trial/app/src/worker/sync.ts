import type { FlushSummary } from "@lnclass/trial-queue"
import { createApi } from "../lib/api.ts"
import { type Identity, identityStore } from "../lib/identity.ts"
import { openQueue, type QueueParts } from "../store/queue.ts"

export type BackgroundParts = Partial<Pick<QueueParts, "api" | "store" | "exclusive" | "create">> & {
  read?: () => Promise<Identity | null>
}

/**
 * Envoie les copies en attente, app fermée comprise. Un échec du réseau rejette : le navigateur réessaiera plus tard.
 * Un cookie refusé n'est pas réessayé : seul l'élève peut se reconnecter.
 */
export async function flushInBackground({
  api = createApi(),
  read = identityStore().read,
  ...parts
}: BackgroundParts = {}): Promise<FlushSummary | null> {
  const student = await read()
  if (!student || student.expired) return null
  const summary = await openQueue({ ...parts, api, identity: () => student }).flush()
  if (summary.pending > 0 && summary.error !== null && summary.error !== "auth") throw new Error(`copies en attente : ${summary.error}`)
  return summary
}
