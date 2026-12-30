// Les bases du téléphone (IndexedDB), lues et écrites par la page et par le service worker.
export type StorageFailure = "full" | "blocked" | "outdated" | "unavailable"

/** full : plus de place ; blocked : un autre onglet garde l'ancienne base ; outdated : cette page est plus vieille que la base. */
export class StorageError extends Error {
  readonly reason: StorageFailure
  constructor(cause: unknown, reason: StorageFailure = reasonOf(cause)) {
    super(cause instanceof Error ? cause.message : reason, { cause })
    this.name = "StorageError"
    this.reason = reason
  }
}

function reasonOf(cause: unknown): StorageFailure {
  const name = cause instanceof DOMException ? cause.name : ""
  if (name === "QuotaExceededError") return "full"
  return name === "VersionError" ? "outdated" : "unavailable"
}

/** Une étape par version, jamais modifiée après sa mise en ligne : un téléphone peut venir de n'importe laquelle. */
export type Upgrade = (db: IDBDatabase, tx: IDBTransaction) => void

const BLOCKED_AFTER_MS = 3_000

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new StorageError(request.error))
  })

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(new StorageError(tx.error))
    tx.onabort = () => reject(new StorageError(tx.error))
  })

export function createDb<Store extends string>(name: string, upgrades: readonly Upgrade[], blockedAfterMs = BLOCKED_AFTER_MS) {
  let opened: Promise<IDBDatabase> | null = null
  const forget = () => {
    opened = null
  }

  function connect(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      // Safari et Firefox en navigation privée peuvent refuser jusqu'à l'appel.
      const request = indexedDB.open(name, upgrades.length)
      let timer: ReturnType<typeof setTimeout> | undefined
      request.onupgradeneeded = ({ oldVersion }) => {
        const tx = request.transaction
        if (tx) for (const upgrade of upgrades.slice(oldVersion)) upgrade(request.result, tx)
      }
      request.onblocked = () => {
        timer = setTimeout(() => reject(new StorageError(null, "blocked")), blockedAfterMs)
      }
      request.onerror = () => {
        clearTimeout(timer)
        reject(new StorageError(request.error))
      }
      request.onsuccess = () => {
        clearTimeout(timer)
        const db = request.result
        // Android peut fermer la base d'une app endormie : le prochain accès la rouvre.
        db.onclose = forget
        // Une version plus récente veut la base : on la lâche, sinon elle attendrait la fermeture de cette page.
        db.onversionchange = () => {
          db.close()
          forget()
        }
        resolve(db)
      }
    })
  }

  function open(): Promise<IDBDatabase> {
    opened ??= connect().catch((error: unknown) => {
      forget()
      throw error instanceof StorageError ? error : new StorageError(error)
    })
    return opened
  }

  /** La base a pu se fermer entre l'ouverture et la transaction : on la rouvre une fois. */
  async function begin(store: Store, mode: IDBTransactionMode, options?: IDBTransactionOptions): Promise<IDBTransaction> {
    try {
      return (await open()).transaction(store, mode, options)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "InvalidStateError")
        throw error instanceof StorageError ? error : new StorageError(error)
      forget()
      return (await open()).transaction(store, mode, options)
    }
  }

  async function write(store: Store, strict: boolean, work: (objects: IDBObjectStore) => void): Promise<void> {
    const tx = await begin(store, "readwrite", { durability: strict ? "strict" : "default" })
    const done = finished(tx)
    try {
      work(tx.objectStore(store))
    } catch (error) {
      done.catch(() => undefined)
      tx.abort()
      throw new StorageError(error)
    }
    await done
  }

  return {
    async get(store: Store, key: string): Promise<unknown> {
      return result((await begin(store, "readonly")).objectStore(store).get(key))
    },
    async entries(store: Store): Promise<[key: string, value: unknown][]> {
      const objects = (await begin(store, "readonly")).objectStore(store)
      const [keys, values] = await Promise.all([result(objects.getAllKeys()), result(objects.getAll())])
      return keys.map((key, index) => [String(key), values[index]])
    },
    /** strict : résolu quand le navigateur a demandé au disque de tout écrire (fsync), pas avant. */
    put: (store: Store, key: string, value: unknown, options: { strict?: boolean } = {}): Promise<void> =>
      write(store, options.strict === true, (objects) => void objects.put(value, key)),
    /** Relit puis remplace en une seule transaction : la page et le service worker ne s'écrasent pas. null : ne rien changer. */
    async update(store: Store, key: string, change: (current: unknown) => unknown, { strict = false } = {}): Promise<void> {
      let failure: unknown = null
      const writing = write(store, strict, (objects) => {
        const reading = objects.get(key)
        reading.onsuccess = () => {
          try {
            const next = change(reading.result)
            if (next !== null) objects.put(next, key)
          } catch (error) {
            failure = error instanceof DOMException ? new StorageError(error) : error
            objects.transaction.abort()
          }
        }
      })
      await writing.catch((error: unknown) => {
        throw failure ?? error
      })
    },
    remove: (store: Store, key: string): Promise<void> => write(store, false, (objects) => void objects.delete(key)),
    removeByPrefix: (store: Store, prefix: string): Promise<void> =>
      write(store, false, (objects) => void objects.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))),
    async close(): Promise<void> {
      const db = await opened
      db?.close()
      forget()
    },
  }
}

export type Db<Store extends string> = ReturnType<typeof createDb<Store>>

const createStores =
  (...names: string[]): Upgrade =>
  (db) => {
    for (const name of names) db.createObjectStore(name)
  }

/** Une seule base pour tous les comptes : chaque clé commence par le compte. meta : l'élève connecté et les mesures. */
export const phone = createDb<"content" | "drafts" | "copies" | "meta">("lnclass-trial", [
  createStores("content", "drafts", "copies", "meta"),
])

/** À part, pour qu'une base de copies perdue se voie : le journal, lui, garde la trace de ce qui a été rendu. */
export const journalDb = createDb<"entries">("lnclass-trial-journal", [createStores("entries")])
