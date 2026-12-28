/** Le Rails.cache des lectures : fetch rend la valeur gardée, sinon joue le bloc et garde son résultat (null compris). */
export interface Cache {
  fetch<T>(key: readonly unknown[], ttlMs: number, load: () => Promise<T>): Promise<T>
}

/** Garde en mémoire du processus ; chaque lecture ratée oublie les entrées périmées, les clés portent des filtres et des jours. */
export class MemoryCache implements Cache {
  readonly #entries = new Map<string, { value: unknown; expiresAt: number }>()

  async fetch<T>(key: readonly unknown[], ttlMs: number, load: () => Promise<T>): Promise<T> {
    const name = JSON.stringify(key)
    const kept = this.#entries.get(name)
    if (kept && kept.expiresAt > Date.now()) return kept.value as T

    const value = await load()
    const now = Date.now()
    for (const [old, entry] of this.#entries) if (entry.expiresAt <= now) this.#entries.delete(old)
    this.#entries.set(name, { value, expiresAt: now + ttlMs })
    return value
  }
}

export const nullCache: Cache = { fetch: (_key, _ttlMs, load) => load() }

export const processCache: Cache = new MemoryCache()
