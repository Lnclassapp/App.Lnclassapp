// La file des copies rendues. Elle tourne en même temps dans la page et dans le service worker, sur le même rangement :
// aucune décision ne suppose d'être seul, et une copie ne quitte « pending » que sur la réponse du serveur pour elle.
import { createKeeper } from "./keeper.ts"
import type { CopyQueue, FlushSummary, HandIn, KeptCopy, QueueOptions } from "./port.ts"
import { byAge, codeOf } from "./rules.ts"
import { createSender, type Flight } from "./sender.ts"

export function createCopyQueue(options: QueueOptions): CopyQueue {
  const { store, studentId, trace } = options
  const { exclusive = (run) => run(), now = () => new Date(), uuid = () => crypto.randomUUID() } = options
  const change = createKeeper(store)
  const sendPending = createSender({ ...options, change })
  const listeners = new Set<(summary: FlushSummary) => void>()

  let running: Promise<FlushSummary> | null = null
  /** Une copie est arrivée pendant l'envoi : il fait un passage de plus. */
  let again = false
  /** Un appel a rejoint l'envoi : s'il échoue, cet appel a droit à son propre essai (réseau ou session revenus entre-temps). */
  let joined = false
  let lastPending = 0

  function flush(): Promise<FlushSummary> {
    if (running) joined = true
    else running = fly()
    return running
  }

  async function fly(): Promise<FlushSummary> {
    const flight: Flight = { synced: 0, rejected: 0, answered: new Set(), failure: null }
    for (;;) {
      again = false
      joined = false
      const student = studentId()
      let error = await pass(student, flight)
      const current = studentId()
      const pending = await countPending(current)
      if (pending === null) error ??= "storage"
      const moved = studentId() !== student && studentId() !== null
      if (again || moved || (joined && error !== null)) continue

      // Dans le même tour que la décision : une copie rendue juste après doit lancer un nouvel envoi.
      running = null
      const summary = { synced: flight.synced, rejected: flight.rejected, pending: pending ?? lastPending, error }
      trace({ event: "queue", pending: summary.pending, error })
      for (const listener of [...listeners]) listener(summary)
      return summary
    }
  }

  async function pass(student: string | null, flight: Flight): Promise<string | null> {
    // Un passage laisse toujours la main : `running` est posé avant toute conclusion.
    await null
    if (student === null) return null
    try {
      return await exclusive(() => sendPending(student, flight))
    } catch (failure) {
      return codeOf(failure)
    }
  }

  async function countPending(student: string | null): Promise<number | null> {
    try {
      const { copies } = await store.readAll()
      lastPending = copies.filter((copy) => copy.student_public_id === student && copy.status === "pending").length
      return lastPending
    } catch (failure) {
      console.warn("copies illisibles", failure)
      return null
    }
  }

  async function handIn(input: HandIn): Promise<KeptCopy> {
    const student = studentId()
    if (student === null) throw new Error("Personne n'est connecté : la copie n'est pas gardée.")

    const copy = freshCopy(input, student, input.client_copy_id ?? uuid(), now())
    let kept: KeptCopy | null = null
    // Déjà rendue : la première version reste. On la réécrit telle quelle, pour ne tracer « kept » que sur des octets au disque.
    if (input.client_copy_id !== undefined) kept = await change(input.client_copy_id, (current) => current ?? copy)
    else await store.write(copy)
    kept ??= copy
    if (kept.student_public_id !== student) throw new Error("Cet identifiant est celui d'une copie d'un autre compte.")

    trace({ event: "kept", id: kept.client_copy_id })
    lastPending += 1
    again = true
    void flush()
    return kept
  }

  async function list(): Promise<KeptCopy[]> {
    const student = studentId()
    const { copies } = await store.readAll()
    return copies.filter((copy) => copy.student_public_id === student).sort((a, b) => byAge(b, a))
  }

  function subscribe(listener: (summary: FlushSummary) => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return { handIn, flush, list, subscribe }
}

function freshCopy(input: HandIn, student: string, id: string, at: Date): KeptCopy {
  return {
    client_copy_id: id,
    exercise_public_id: input.pack.exercise_public_id,
    pack_token: input.pack.pack_token,
    started_at: input.started_at,
    submitted_at: at.toISOString(),
    // L'écran peut encore changer ses réponses pendant l'écriture.
    answers: structuredClone(input.answers),
    student_public_id: student,
    provisional_percent: input.provisional_percent,
    status: "pending",
    reason: null,
    server_percent: null,
  }
}
