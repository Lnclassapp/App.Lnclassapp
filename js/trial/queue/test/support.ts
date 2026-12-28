import type { ExercisePack, SyncResult, TraceEvent } from "@lnclass/trial-contract"
import { createCopyQueue, type HandIn, type QueueOptions } from "../src/index.ts"
import { createMemoryStore, FakeServer } from "../src/testing/index.ts"

const pack: ExercisePack = {
  exercise_public_id: "exo-1",
  title: "Les fractions",
  subject: "Mathématiques",
  questions: [],
  digest: "d",
  pack_token: "jeton",
  issued_at: "2026-12-28T08:00:00.000Z",
}

export const answersOf = (text: string) => ({ "1": { response_text: text } })

export const paper = (id?: string, text = `réponse ${id}`): HandIn => ({
  pack,
  answers: answersOf(text),
  provisional_percent: 80,
  started_at: "2026-12-28T08:00:00.000Z",
  ...(id === undefined ? {} : { client_copy_id: id }),
})

/** Une horloge qui avance d'une seconde par copie : l'ordre d'envoi est connu. */
export function ticking(): () => Date {
  let ticks = 0
  return () => new Date(Date.UTC(2026, 11, 28, 9, 0, ticks++))
}

export type Phone = ReturnType<typeof setUp>
export function setUp(overrides: Partial<QueueOptions> & { atomic?: boolean } = {}) {
  const { atomic = true, ...options } = overrides
  const server = new FakeServer("awa")
  const store = createMemoryStore({ atomic })
  const account: { id: string | null } = { id: "awa" }
  const events: TraceEvent[] = []
  const queue = createCopyQueue({
    store,
    send: server.send(),
    studentId: () => account.id,
    trace: (event) => events.push(event),
    now: ticking(),
    ...options,
  })
  const status = (id: string) => store.disk.visible.get(id)?.status
  const traced = (kind: TraceEvent["event"]) => events.flatMap((event) => (event.event === kind && "id" in event ? [event.id] : []))
  return { server, store, account, events, queue, status, traced }
}

/** Range des copies sans rien envoyer, puis rend le réseau. */
export async function handInOffline(phone: Phone, ids: readonly string[], text?: string): Promise<void> {
  const cookie = phone.server.cookie
  phone.server.cookie = null
  for (const id of ids) await phone.queue.handIn(paper(id, text ?? `réponse ${id}`))
  await phone.queue.flush()
  phone.server.cookie = cookie
  phone.server.requests.length = 0
}

export const ids = (count: number, prefix = "copie"): string[] =>
  Array.from({ length: count }, (_, index) => `${prefix}-${String(index).padStart(3, "0")}`)

export const rejected = (id: string, reason: string): SyncResult => ({ client_copy_id: id, status: "rejected", reason }) as SyncResult

/** Une promesse tenue de l'extérieur. */
export function gate() {
  let open: () => void = () => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}
