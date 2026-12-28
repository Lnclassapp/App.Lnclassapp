import { useSyncExternalStore } from "react"

export type Observable<T> = { get(): T; set(value: T): void; subscribe(listener: () => void): () => void }

export function observable<T>(initial: T): Observable<T> {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set(value) {
      if (Object.is(value, current)) return
      current = value
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

/** Le serveur du site rend toujours l'état de départ : le téléphone prend la suite après l'hydratation. */
export function useObservable<T>(source: Observable<T>, initial: T): T {
  return useSyncExternalStore(source.subscribe, source.get, () => initial)
}
