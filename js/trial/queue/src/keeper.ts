import type { CopyStore, KeptCopy } from "./port.ts"

type Change = (current: KeptCopy | null) => KeptCopy | null
/** Remplace une copie d'après sa version rangée ; rend ce qui a été écrit, ou null. */
export type ChangeCopy = (id: string, change: Change) => Promise<KeptCopy | null>

export function createKeeper(store: CopyStore): ChangeCopy {
  const turns = new Map<string, Promise<unknown>>()

  async function readThenWrite(id: string, change: Change): Promise<void> {
    const { copies } = await store.readAll()
    const next = change(copies.find((copy) => copy.client_copy_id === id) ?? null)
    if (next) await store.write(next)
  }

  /** Sans `update` : au moins une seule à la fois par copie, dans ce contexte. */
  async function inTurn(id: string, change: Change): Promise<void> {
    const turn = Promise.allSettled([turns.get(id)]).then(() => readThenWrite(id, change))
    turns.set(id, turn)
    try {
      await turn
    } finally {
      if (turns.get(id) === turn) turns.delete(id)
    }
  }

  return async (id, change) => {
    const written: { copy: KeptCopy | null } = { copy: null }
    const remember: Change = (current) => {
      written.copy = change(current)
      return written.copy
    }
    await (store.update ? store.update(id, remember) : inTurn(id, remember))
    return written.copy
  }
}
