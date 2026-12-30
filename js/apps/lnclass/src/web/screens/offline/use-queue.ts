import { useCallback, useEffect, useRef, useState } from "react"
import { gradeOf } from "./grade.ts"
import { currentKey, deleteCopy, getPack, listCopies, type StoredCopy } from "./store.ts"
import { QUEUE_EVENT, SENDING_EVENT, type SyncSummary } from "./sync.ts"

export type RejectedCopy = { readonly id: string; readonly reason: string; readonly title: string }
export type Queue = {
  readonly pending: number
  readonly sending: boolean
  /** Le dernier envoi a échoué. */
  readonly failed: boolean
  /** Les notes sur 20 des copies envoyées depuis l'ouverture de la page ; null, une copie à refaire. */
  readonly sent: readonly (number | null)[]
  readonly rejected: readonly RejectedCopy[]
}
export const EMPTY_QUEUE: Queue = { pending: 0, sending: false, failed: false, sent: [], rejected: [] }

/** La file des copies de la clé de la page, jamais celle d'une autre. Une copie envoyée est dite une fois, puis sort de la file. */
export function useQueue(): Queue & { dismiss: (id: string) => Promise<void> } {
  const [queue, setQueue] = useState(EMPTY_QUEUE)
  const refresh = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    const state = { sending: false, failed: false, gone: false }
    const sent = new Map<string, number | null>()
    const read = async () => {
      const key = currentKey()
      if (!key) return setQueue(EMPTY_QUEUE)
      const copies = await listCopies(key)
      for (const copy of copies.filter(({ status }) => status === "synced")) {
        sent.set(copy.client_copy_id, gradeOf(copy.server_percent ?? copy.provisional_percent, copy.earns_grade))
        await deleteCopy(key, copy.client_copy_id)
      }
      const rejected = await Promise.all(copies.filter(({ status }) => status === "rejected").map((copy) => rejectedCopy(key, copy)))
      const pending = copies.filter(({ status }) => status === "pending").length
      if (!state.gone) setQueue({ pending, sending: state.sending, failed: state.failed, sent: [...sent.values()], rejected })
    }
    refresh.current = () => read().catch((error: unknown) => console.error("File des copies hors ligne : affichage impossible", error))
    const onSending = () => {
      Object.assign(state, { sending: true, failed: false })
      void refresh.current()
    }
    const onQueue = (event: Event) => {
      const summary = (event as CustomEvent<SyncSummary | null>).detail
      Object.assign(state, { sending: false, failed: Boolean(summary?.error) })
      void refresh.current()
    }
    window.addEventListener(SENDING_EVENT, onSending)
    window.addEventListener(QUEUE_EVENT, onQueue)
    void refresh.current()
    return () => {
      state.gone = true
      window.removeEventListener(SENDING_EVENT, onSending)
      window.removeEventListener(QUEUE_EVENT, onQueue)
    }
  }, [])

  /** « J'ai compris » : la copie refusée quitte le téléphone. */
  const dismiss = useCallback(async (id: string) => {
    const key = currentKey()
    if (!key) return
    try {
      await deleteCopy(key, id)
    } catch (error) {
      console.error("Copie refusée non retirée", error)
    }
    await refresh.current()
  }, [])
  return { ...queue, dismiss }
}

/** Le titre se lit dans le paquet gardé de l'exercice, quand il y est encore. */
async function rejectedCopy(key: string, copy: StoredCopy): Promise<RejectedCopy> {
  const pack = await getPack(key, copy.exercise_public_id).catch(() => null)
  return { id: copy.client_copy_id, reason: copy.reason ?? "", title: typeof pack?.title === "string" ? pack.title : "" }
}
