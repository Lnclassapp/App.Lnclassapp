// Un disque en mémoire qui ment comme un vrai : ce qui est écrit mais pas encore synchronisé peut disparaître à la coupure.
import type { CopyStore, KeptCopy } from "../port.ts"

/** Un point d'attente. Le monde simulé choisit quand il passe, et s'il échoue ; hors simulation, il passe tout de suite. */
export type Gate = <T>(label: string, run: () => T, faults?: Record<string, () => T>) => Promise<T>
export const straight: Gate = async (_label, run) => run()

export class Disk {
  /** Ce que lisent les contextes. */
  readonly visible = new Map<string, KeptCopy>()
  /** Ce qui survit à une coupure de courant. */
  readonly durable = new Map<string, KeptCopy>()
  readonly corrupt = new Set<string>()
  /** Retours en arrière observés, « synced » vers autre chose : interdits avec un rangement qui a `update`. */
  readonly regressions: string[] = []

  put(copy: KeptCopy): void {
    const id = copy.client_copy_id
    if (this.visible.get(id)?.status === "synced" && copy.status !== "synced") this.regressions.push(id)
    this.visible.set(id, structuredClone(copy))
    this.corrupt.delete(id)
  }

  sync(id: string): void {
    const copy = this.visible.get(id)
    if (copy) this.durable.set(id, copy)
  }

  unsynced(): string[] {
    return [...this.visible.keys()].filter((id) => this.visible.get(id) !== this.durable.get(id))
  }

  /** Coupure de courant : chaque écriture non synchronisée est perdue, sauf celles de `survivors`. */
  powerCut(survivors: readonly string[] = []): void {
    for (const id of survivors) this.sync(id)
    this.visible.clear()
    for (const [id, copy] of this.durable) this.visible.set(id, copy)
  }
}

/** Le CopyStore de ce disque. `atomic` : avec `update`, comme une transaction IndexedDB ; sinon `write` et `readAll` seulement. */
export function createDiskStore(disk: Disk, gate: Gate = straight, { atomic = true } = {}): CopyStore {
  const refuse = (): never => {
    throw new Error("disque plein")
  }

  async function commit(id: string, apply: () => boolean): Promise<void> {
    const written = await gate("disk:write", apply, { full: refuse })
    if (!written) return
    // Écrit mais annoncé en échec : la base s'est fermée entre les deux.
    await gate("disk:sync", () => disk.sync(id), { closed: refuse })
  }

  const store: CopyStore = {
    write: (copy) =>
      commit(copy.client_copy_id, () => {
        disk.put(copy)
        return true
      }),
    readAll: () =>
      gate("disk:read", () => ({ copies: structuredClone([...disk.visible.values()]), corrupt: [...disk.corrupt] }), {
        unreadable: refuse,
      }),
  }
  if (!atomic) return store

  return {
    ...store,
    update: (id, change) =>
      commit(id, () => {
        const next = change(structuredClone(disk.visible.get(id)) ?? null)
        if (next) disk.put(next)
        return next !== null
      }),
  }
}

/** Un rangement en mémoire, pour les tests qui ne simulent pas de panne. */
export function createMemoryStore(options?: { atomic?: boolean }): CopyStore & { disk: Disk } {
  const disk = new Disk()
  return { ...createDiskStore(disk, straight, options), disk }
}
