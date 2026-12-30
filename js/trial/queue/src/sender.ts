// Un passage : lire ce qui attend, l'envoyer par lots, ranger chaque réponse.
import { ACCOUNT_CHANGED, type SyncResult } from "@lnclass/trial-contract"
import type { ChangeCopy } from "./keeper.ts"
import type { KeptCopy, QueueOptions } from "./port.ts"
import { blamesACopy, codeOf, planBatches, readResult, type Settled, settle, toSent } from "./rules.ts"

/** Tant de copies refusées en 500 une par une, sans une seule réussite : c'est le serveur qui est en panne, pas les copies. */
const LONE_CRASHES_MAX = 8

/** Un envoi, tous ses passages compris. `answered` : déjà essayées, à ne pas renvoyer. `failure` : le premier échec d'une de ces copies. */
export type Flight = { synced: number; rejected: number; answered: Set<string>; failure: string | null }

type Sender = Pick<QueueOptions, "store" | "send" | "studentId" | "trace"> & { change: ChangeCopy }

/** Rend le premier échec, ou null. Un échec qui vise tout l'envoi l'arrête ; celui d'une copie laisse passer les autres. */
export function createSender({ store, send, studentId, trace, change }: Sender) {
  const suspects = new Set<string>()

  return async function sendPending(student: string, flight: Flight): Promise<string | null> {
    const read = await readStore()
    if (read === null) return "storage"

    const waiting = read.copies.filter(
      (copy) => copy.status === "pending" && copy.student_public_id === student && !flight.answered.has(copy.client_copy_id),
    )
    const { batches, oversize } = planBatches(student, waiting, suspects)
    let delivered = false
    let loneCrashes = 0

    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      if (studentId() !== student) return ACCOUNT_CHANGED

      const reply = await attempt(student, batch)
      if ("results" in reply) {
        delivered = true
        if (!(await record(student, batch, reply.results, flight))) return ACCOUNT_CHANGED
      } else if (!blamesACopy(reply.failure)) return reply.failure
      else if (batch.length > 1) {
        const half = Math.ceil(batch.length / 2)
        batches.unshift(batch.slice(0, half), batch.slice(half))
      } else {
        for (const copy of batch) suspects.add(copy.client_copy_id)
        postpone(batch, reply.failure, flight)
        if (reply.failure === "http_500") loneCrashes += 1
        if (!delivered && loneCrashes >= LONE_CRASHES_MAX) return reply.failure
      }
    }
    if (flight.failure !== null) return flight.failure
    if (oversize.length > 0) return "oversize"
    return read.corrupt.length > 0 ? "corrupt" : null
  }

  async function readStore() {
    try {
      return await store.readAll()
    } catch (failure) {
      console.warn("copies illisibles", failure)
      return null
    }
  }

  async function attempt(student: string, batch: KeptCopy[]): Promise<{ results: SyncResult[] } | { failure: string }> {
    try {
      const results: unknown = await send(student, batch.map(toSent))
      return Array.isArray(results) ? { results } : { failure: "unreadable" }
    } catch (failure) {
      return { failure: codeOf(failure) }
    }
  }

  function postpone(copies: Iterable<KeptCopy>, why: string, flight: Flight): void {
    for (const copy of copies) {
      flight.answered.add(copy.client_copy_id)
      flight.failure ??= why
    }
  }

  /** Range chaque réponse. false : le compte a changé ; rien de plus n'est noté, le serveur redira already_synced. */
  async function record(student: string, batch: KeptCopy[], results: SyncResult[], flight: Flight): Promise<boolean> {
    const unanswered = new Map(batch.map((copy) => [copy.client_copy_id, copy]))
    for (const result of results) {
      const copy = unanswered.get(result?.client_copy_id)
      if (!copy) continue
      if (studentId() !== student) return false

      unanswered.delete(copy.client_copy_id)
      suspects.delete(copy.client_copy_id)
      flight.answered.add(copy.client_copy_id)
      const reading = readResult(result)
      if ("waits" in reading) postpone([copy], reading.waits, flight)
      else await save(copy, reading.settled, flight)
    }
    postpone(unanswered.values(), "unanswered", flight)
    return true
  }

  async function save(copy: KeptCopy, settled: Settled, flight: Flight): Promise<void> {
    let written: KeptCopy | null
    try {
      written = await change(copy.client_copy_id, (current) => settle(current ?? copy, settled))
    } catch (failure) {
      // Le serveur a la copie, le téléphone la croit en attente : elle repartira, et le serveur dira already_synced.
      console.warn("réponse du serveur non notée", failure)
      return postpone([copy], "storage", flight)
    }
    // null : l'autre contexte l'a déjà notée, et tracée.
    if (written === null) return
    flight[settled.status] += 1
    const id = copy.client_copy_id
    trace(
      settled.status === "synced"
        ? { event: "synced", id, percent: settled.server_percent }
        : { event: "rejected", id, reason: settled.reason },
    )
  }
}
