import { vi } from "vitest"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"
import type { NewCopy } from "#web/screens/offline/store.ts"

export const KEY = "0123456789abcdef"
export const OTHER = "fedcba9876543210"

type Row = Record<string, unknown>
type Table = { keyPath: string; rows: Map<unknown, Row> }
type Handler = (() => void) | null | undefined
class Asked {
  result: unknown
  error: unknown = null
  onsuccess: Handler
  onerror: Handler
  onupgradeneeded: Handler
}

/** Un IndexedDB en mémoire, juste assez pour store.ts. Une transaction se termine quand les micro-tâches sont vidées. */
export class FakeDatabases {
  readonly databases = new Map<string, Map<string, Table>>()
  failNextPut: unknown = null
  failOpen: unknown = null

  open(name: string): Asked {
    const request = new Asked()
    queueMicrotask(() => {
      if (this.failOpen) {
        request.error = this.failOpen
        return request.onerror?.()
      }
      const existing = this.databases.get(name)
      const tables = existing ?? new Map<string, Table>()
      this.databases.set(name, tables)
      request.result = {
        objectStoreNames: { contains: (table: string) => tables.has(table) },
        createObjectStore: (table: string, { keyPath }: { keyPath: string }) => tables.set(table, { keyPath, rows: new Map() }),
        transaction: (_names: string[], mode: string) => this.transaction(tables, mode),
        close() {},
      }
      if (!existing) request.onupgradeneeded?.()
      request.onsuccess?.()
    })
    return request
  }

  deleteDatabase(name: string): Asked {
    const request = new Asked()
    queueMicrotask(() => {
      this.databases.delete(name)
      request.onsuccess?.()
    })
    return request
  }

  private transaction(tables: Map<string, Table>, mode: string) {
    const current: { error: unknown; oncomplete?: Handler; onerror?: Handler; objectStore?: unknown } = { error: null }
    setTimeout(() => (current.error ? current.onerror?.() : current.oncomplete?.()), 0)
    const ask = (work: () => unknown) => {
      const request = new Asked()
      queueMicrotask(() => {
        try {
          request.result = work()
          request.onsuccess?.()
        } catch (error) {
          request.error = current.error = error
          request.onerror?.()
        }
      })
      return request
    }
    current.objectStore = (name: string) => {
      const { keyPath, rows } = tables.get(name) as Table
      const write = (work: () => unknown) =>
        ask(() => {
          if (mode !== "readwrite") throw new DOMException("lecture seule", "ReadOnlyError")
          return work()
        })
      return {
        get: (key: string) => ask(() => structuredClone(rows.get(key))),
        getAll: () => ask(() => [...rows.values()].map((row) => structuredClone(row))),
        put: (value: Row) =>
          write(() => {
            const failure = this.failNextPut
            this.failNextPut = null
            if (failure) throw failure
            rows.set(value[keyPath], structuredClone(value))
          }),
        delete: (key: string) => write(() => void rows.delete(key)),
        clear: () => write(() => rows.clear()),
      }
    }
    return current
  }
}

/** Un téléphone neuf : base vide, caches à surveiller, page d'un compte connecté. À appeler avant chaque test. */
export function freshPhone(): { databases: FakeDatabases; deletedCaches: string[] } {
  const databases = new FakeDatabases()
  const deletedCaches: string[] = []
  vi.unstubAllGlobals()
  vi.stubGlobal("__ASSETS_VERSION__", "test")
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("indexedDB", databases)
  vi.stubGlobal("caches", { delete: async (name: string) => deletedCaches.push(name) > 0 })
  localStorage.clear()
  document.head.innerHTML = ""
  setMeta("lnclass-offline-key", KEY)
  return { databases, deletedCaches }
}

export function setMeta(name: string, content: string | null): void {
  document.head.querySelector(`meta[name="${name}"]`)?.remove()
  if (content === null) return
  const meta = document.createElement("meta")
  meta.name = name
  meta.content = content
  document.head.append(meta)
}

export const setOnline = (isOnline: boolean): void => void vi.spyOn(navigator, "onLine", "get").mockReturnValue(isOnline)

/** Fait taire la console et rend ses messages. */
export function quiet(level: "warn" | "error"): unknown[][] {
  const lines: unknown[][] = []
  vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void lines.push(args))
  return lines
}

/** Dix tours de minuterie, et non une durée : une machine chargée laisse quand même finir les transactions en chaîne. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setTimeout(resolve, 2))
}

export const copy = (id: string, extra: Partial<NewCopy> = {}): NewCopy => ({
  client_copy_id: id,
  exercise_public_id: "ex1",
  pack_token: "tok",
  started_at: "2026-11-12T10:00:00Z",
  submitted_at: "2026-11-12T10:10:00Z",
  answers: {},
  provisional_percent: 50,
  ...extra,
})

export const pack = (exercise = "ex1", extra: Partial<OfflinePackModel> = {}): OfflinePackModel => ({
  exercise_public_id: exercise,
  title: "La méiose",
  digest: "d",
  issued_at: "2026-11-12T09:00:00Z",
  token: "tok",
  questions: [],
  ...extra,
})
