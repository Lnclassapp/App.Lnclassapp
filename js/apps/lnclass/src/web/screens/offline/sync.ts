// L'envoi des copies rendues hors ligne, par 20. Seule la file de la clé de la page part, sans la note locale : le serveur recorrige.
import type { SyncResults } from "#contracts/assessment/offline-copy-syncs.ts"
import { REQUEST_HEADER } from "#web/lib/api.ts"
import { currentKey, listCopies, type StoredCopy, updateCopy } from "./store.ts"

export const BATCH_SIZE = 20
export const ENDPOINT = "/api/offline_copies"
export const QUEUE_EVENT = "lnclass:offline-queue"
export const SENDING_EVENT = "lnclass:offline-sending"
/** Ces copies repartent au prochain envoi : l'abonnement, la pause passeront. */
const KEEP_PENDING = ["paused", "locked", "error"]
const SENT_FIELDS = ["client_copy_id", "exercise_public_id", "pack_token", "started_at", "submitted_at", "answers"] as const

/** error : null, ou le premier échec (network, auth, unreadable, store, http_<statut>). */
export type SyncSummary = { synced: number; rejected: number; pending: number; expired: number; error: string | null }
type Options = { key?: string | null; fetchImpl?: typeof fetch }

let inFlight: Promise<SyncSummary> | null = null

/** Envoie la file de la clé courante. Deux appels en même temps partagent le même envoi. */
export function flush(options: Options = {}): Promise<SyncSummary> {
  inFlight ??= run(options).finally(() => {
    inFlight = null
  })
  return inFlight
}

const tell = (summary: SyncSummary, name = QUEUE_EVENT): void => void window.dispatchEvent(new CustomEvent(name, { detail: summary }))

async function run({ key = currentKey(), fetchImpl = (...args) => fetch(...args) }: Options): Promise<SyncSummary> {
  const summary: SyncSummary = { synced: 0, rejected: 0, pending: 0, expired: 0, error: null }
  if (!key) return summary
  // Quoi qu'il arrive (échec d'IndexedDB compris), la page est prévenue : « Envoi… » ne reste jamais affiché.
  try {
    const waiting = await listCopies(key, { status: "pending" })
    summary.pending = waiting.length
    if (navigator.onLine === false || waiting.length === 0) return summary
    tell(summary, SENDING_EVENT)
    for (let from = 0; from < waiting.length && summary.error === null; from += BATCH_SIZE)
      await sendBatch(key, waiting.slice(from, from + BATCH_SIZE), fetchImpl, summary)
    return summary
  } finally {
    tell(summary)
  }
}

/** Un lot. Un échec est écrit dans le résumé ; la file reste telle quelle. */
async function sendBatch(key: string, batch: readonly StoredCopy[], fetchImpl: typeof fetch, summary: SyncSummary): Promise<void> {
  const reply = await post(batch, fetchImpl)
  if (typeof reply === "string") {
    summary.error = reply
    return
  }
  const sent = new Set(batch.map((copy) => copy.client_copy_id))
  for (const result of reply) {
    try {
      await apply(key, result, summary, sent)
    } catch (error) {
      console.error("Copie hors ligne : statut non mis à jour", error)
      summary.error ??= "store"
    }
  }
}

/** Les résultats du serveur, ou le motif de l'échec. */
async function post(batch: readonly StoredCopy[], fetchImpl: typeof fetch): Promise<SyncResults["results"] | string> {
  let response: Response
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json", [REQUEST_HEADER]: "1" },
      body: JSON.stringify({ copies: batch.map((copy) => Object.fromEntries(SENT_FIELDS.map((field) => [field, copy[field]]))) }),
    })
  } catch {
    return "network"
  }
  // Une session perdue : 401, ou la page de connexion d'un serveur Rails, qui répond 200 à fetch.
  if (response.status === 401 || response.redirected || response.headers.get("content-type")?.includes("text/html")) return "auth"
  if (!response.ok) return `http_${response.status}`
  try {
    const { results } = (await response.json()) as SyncResults
    return Array.isArray(results) ? results : "unreadable"
  } catch {
    return "unreadable"
  }
}

async function apply(key: string, result: SyncResults["results"][number], summary: SyncSummary, sent: ReadonlySet<string>): Promise<void> {
  const id = result?.client_copy_id
  if (!id || !sent.has(id)) return
  if (result.status !== "rejected") {
    await updateCopy(key, id, { status: "synced", server_percent: result.percent, result_url: result.url, reason: null })
    summary.synced += 1
    summary.pending -= 1
  } else if (KEEP_PENDING.includes(result.reason)) {
    await updateCopy(key, id, { reason: result.reason })
  } else {
    await updateCopy(key, id, { status: "rejected", reason: result.reason })
    summary.rejected += 1
    summary.pending -= 1
    if (result.reason === "expired") summary.expired += 1
  }
}
