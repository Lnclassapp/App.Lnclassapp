// Les règles de la file, sans effet : ce qui part, et ce qu'une réponse du serveur change.
import {
  ACCOUNT_CHANGED,
  MAX_COPIES_PER_SEND,
  MAX_SEND_BYTES,
  RETRYABLE,
  type RejectReason,
  type SentCopy,
  type SyncResult,
} from "@lnclass/trial-contract"
import { type KeptCopy, SendError } from "./port.ts"

const KNOWN_REASONS: Record<RejectReason, true> = {
  wrong_owner: true,
  expired: true,
  stale: true,
  paused: true,
  locked: true,
  forbidden: true,
  invalid: true,
  error: true,
}

/** Les refus qu'une seule copie peut causer pour tout son lot. Les autres (401, 403, 429, 503…) visent l'envoi entier. */
const BLAMES_A_COPY: readonly string[] = ["http_400", "http_413", "http_422", "http_500"]
export const blamesACopy = (code: string): boolean => BLAMES_A_COPY.includes(code)

/** Jamais la note du téléphone, ni un champ de rangement. */
export const toSent = (copy: KeptCopy): SentCopy => ({
  client_copy_id: copy.client_copy_id,
  exercise_public_id: copy.exercise_public_id,
  pack_token: copy.pack_token,
  started_at: copy.started_at,
  submitted_at: copy.submitted_at,
  answers: copy.answers,
})

const encoder = new TextEncoder()
export const bodyBytes = (studentId: string, copies: readonly SentCopy[]): number =>
  encoder.encode(JSON.stringify({ student_public_id: studentId, copies })).length

/**
 * Les lots, la copie la plus ancienne d'abord. Une copie qui a déjà fait échouer un envoi (`suspects`) part seule et en dernier :
 * elle ne bloque plus les autres.
 */
export function planBatches(studentId: string, waiting: readonly KeptCopy[], suspects: ReadonlySet<string>) {
  const batches: KeptCopy[][] = []
  const alone: KeptCopy[][] = []
  const oversize: KeptCopy[] = []
  const envelope = bodyBytes(studentId, [])
  let batch: KeptCopy[] = []
  let bytes = 0
  for (const copy of [...waiting].sort(byAge)) {
    const size = bodyBytes(studentId, [toSent(copy)]) - envelope
    if (envelope + size > MAX_SEND_BYTES) oversize.push(copy)
    else if (suspects.has(copy.client_copy_id)) alone.push([copy])
    else {
      // + 1 : la virgule entre deux copies.
      if (batch.length === 0 || batch.length === MAX_COPIES_PER_SEND || bytes + 1 + size > MAX_SEND_BYTES) {
        batch = []
        batches.push(batch)
        bytes = envelope + size
      } else bytes += 1 + size
      batch.push(copy)
    }
  }
  return { batches: [...batches, ...alone], oversize }
}

export function byAge(a: KeptCopy, b: KeptCopy): number {
  return compare(a.submitted_at, b.submitted_at) || compare(a.client_copy_id, b.client_copy_id)
}
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export type Settled =
  { status: "synced"; reason: null; server_percent: number } | { status: "rejected"; reason: RejectReason; server_percent: null }

/** Ce qu'un résultat décide : un état définitif, ou la raison pour laquelle la copie attend encore. */
export function readResult(result: SyncResult): { settled: Settled } | { waits: string } {
  if (result.status === "synced" || result.status === "already_synced")
    return { settled: { status: "synced", reason: null, server_percent: result.percent } }
  // Un état ou une raison que cette version de l'app ne connaît pas n'est pas un refus définitif.
  if (result.status !== "rejected" || !Object.hasOwn(KNOWN_REASONS, result.reason)) return { waits: "unanswered" }
  if (RETRYABLE.includes(result.reason)) return { waits: result.reason }
  return { settled: { status: "rejected", reason: result.reason, server_percent: null } }
}

/** « synced » est définitif ; un refus ne remplace qu'une copie en attente. null : ne rien écrire. */
export function settle(current: KeptCopy, settled: Settled): KeptCopy | null {
  if (current.status === "synced") return null
  if (current.status === "rejected" && settled.status === "rejected") return null
  return { ...current, ...settled }
}

export function codeOf(failure: unknown): string {
  if (failure instanceof SendError) return failure.code === "http_409" ? ACCOUNT_CHANGED : failure.code
  // Un bogue, pas une panne prévue : son texte arrive jusqu'aux traces.
  return failure instanceof Error ? `${failure.name}: ${failure.message}` : String(failure)
}
