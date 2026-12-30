// La base locale du téléphone : une base IndexedDB par clé d'appareil, avec les paquets de corrigé et les copies en file.
// Les noms (base, tables, clés) sont ceux de Rails : une copie rendue hors ligne avant la bascule part encore après.
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"

const KEY_PATTERN = /^[0-9a-f]{16}$/
const DB_PREFIX = "lnclass-offline-"
const PAGES_CACHE_PREFIX = "lnclass-pages-"
const REMEMBERED_KEY = "lnclass-offline-key"
const META_SELECTOR = 'meta[name="lnclass-offline-key"]'
const DB_VERSION = 1
const MAX_AGE_MS = 30 * 24 * 3600 * 1000

/** unavailable : IndexedDB absent ou refusé ; quota : stockage plein. */
export type StoreErrorCode = "unavailable" | "quota" | "invalid_key" | "invalid" | "not_found" | "purge_failed" | "before_purge"

export class OfflineStoreError extends Error {
  readonly code: StoreErrorCode
  /** Toutes les erreurs d'une purge ; la première est aussi la cause. */
  readonly errors: readonly unknown[]
  constructor(code: StoreErrorCode, message: string, { cause, errors = [] }: { cause?: unknown; errors?: readonly unknown[] } = {}) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = "OfflineStoreError"
    this.code = code
    this.errors = errors
  }
}

export type StoredPack = OfflinePackModel & { readonly stored_at: string }
export type CopyStatus = "pending" | "synced" | "rejected"
export type StoredCopy = {
  readonly client_copy_id: string
  readonly exercise_public_id: string
  readonly pack_token: string
  readonly started_at: string
  readonly submitted_at: string
  readonly answers: Readonly<Record<string, unknown>>
  readonly provisional_percent: number
  /** Faux : copie presque vide, sans note (« À refaire »). Reste sur le téléphone. */
  readonly earns_grade?: boolean
  readonly status: CopyStatus
  readonly reason?: string | null
  readonly server_percent?: number | null
  readonly result_url?: string
}
export type NewCopy = Omit<StoredCopy, "status"> & { readonly status?: CopyStatus }

const messageOf = (error: unknown): string => (error instanceof Error && error.message) || String(error)
const fromError = (error: unknown): OfflineStoreError => {
  if (error instanceof OfflineStoreError) return error
  const isQuota = typeof error === "object" && error !== null && "name" in error && error.name === "QuotaExceededError"
  return new OfflineStoreError(isQuota ? "quota" : "unavailable", messageOf(error), { cause: error })
}
const failed = (code: "purge_failed" | "before_purge", errors: readonly unknown[]) =>
  new OfflineStoreError(code, messageOf(errors[0]), { cause: errors[0], errors })

function assertKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) throw new OfflineStoreError("invalid_key", "Clé d'appareil illisible")
}

const asPromise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(fromError(request.error))
  })
const finished = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(fromError(transaction.error))
    transaction.onabort = () => reject(fromError(transaction.error))
  })

/** La clé de la page courante, posée par le serveur ; null sans connexion. */
export const currentKey = (): string | null => document.querySelector<HTMLMetaElement>(META_SELECTOR)?.content || null

/** Range la clé courante sur l'appareil et rend la précédente (null la première fois) : un changement fait purger l'ancienne. */
export function rememberKey(key: string): string | null {
  assertKey(key)
  try {
    const previous = localStorage.getItem(REMEMBERED_KEY)
    localStorage.setItem(REMEMBERED_KEY, key)
    return previous
  } catch (error) {
    throw fromError(error)
  }
}

function factory(): IDBFactory {
  // Absent en navigation privée de certains navigateurs.
  const found: IDBFactory | undefined = globalThis.indexedDB
  if (!found) throw new OfflineStoreError("unavailable", "IndexedDB n'est pas disponible")
  return found
}

export async function openDb(key: string): Promise<IDBDatabase> {
  assertKey(key)
  const databases = factory()
  try {
    const request = databases.open(`${DB_PREFIX}${key}`, DB_VERSION)
    request.onupgradeneeded = () => {
      const { result } = request
      if (!result.objectStoreNames.contains("packs")) result.createObjectStore("packs", { keyPath: "exercise_public_id" })
      if (!result.objectStoreNames.contains("copies")) result.createObjectStore("copies", { keyPath: "client_copy_id" })
    }
    const database = await asPromise(request)
    // Un autre onglet ouvert ne doit pas bloquer la purge.
    database.onversionchange = () => database.close()
    return database
  } catch (error) {
    throw fromError(error)
  }
}

type StoreName = "packs" | "copies"
type Stores = (name: StoreName) => IDBObjectStore

/** Une transaction : `work` pose ses requêtes et rend leur résultat ; la base est refermée dans tous les cas. */
async function inTransaction<T>(
  key: string,
  names: StoreName[],
  mode: IDBTransactionMode,
  work: (stores: Stores) => Promise<T>,
): Promise<T> {
  const database = await openDb(key)
  try {
    const transaction = database.transaction(names, mode)
    const done = finished(transaction)
    done.catch(() => {}) // si `work` échoue d'abord, c'est son erreur qui remonte : celle-ci n'est pas une seconde alerte
    const result = await work((name) => transaction.objectStore(name))
    await done
    return result
  } catch (error) {
    throw fromError(error)
  } finally {
    database.close()
  }
}

/** Le paquet tel que rendu par le serveur ; la date de rangement est posée ici. */
export async function putPack(key: string, pack: OfflinePackModel): Promise<void> {
  if (!pack?.exercise_public_id) throw new OfflineStoreError("invalid", "Paquet sans exercice")
  const stored: StoredPack = { ...pack, stored_at: new Date().toISOString() }
  await inTransaction(key, ["packs"], "readwrite", (stores) => asPromise(stores("packs").put(stored)))
}

/** Le paquet, ou null s'il est absent ou vieux de plus de 30 jours (il est alors retiré). */
export async function getPack(key: string, exercisePublicId: string): Promise<StoredPack | null> {
  const read = (stores: Stores): Promise<StoredPack | undefined> => asPromise(stores("packs").get(exercisePublicId))
  const pack = await inTransaction(key, ["packs"], "readonly", read)
  if (!pack) return null
  if (Date.now() - Date.parse(pack.stored_at) <= MAX_AGE_MS) return pack
  await deletePack(key, exercisePublicId)
  return null
}

/** Retire le paquet d'un exercice (accès refusé par le serveur) ; absent, sans effet. */
export const deletePack = (key: string, exercisePublicId: string): Promise<void> =>
  inTransaction(key, ["packs"], "readwrite", (stores) => asPromise(stores("packs").delete(exercisePublicId)))

export async function putCopy(key: string, copy: NewCopy): Promise<void> {
  if (!copy?.client_copy_id) throw new OfflineStoreError("invalid", "Copie sans identifiant")
  await inTransaction(key, ["copies"], "readwrite", (stores) => asPromise(stores("copies").put({ status: "pending", ...copy })))
}

/** Les copies de la clé, les plus anciennes d'abord. */
export async function listCopies(key: string, { status }: { status?: CopyStatus } = {}): Promise<StoredCopy[]> {
  const read = (stores: Stores): Promise<StoredCopy[]> => asPromise(stores("copies").getAll())
  const all = await inTransaction(key, ["copies"], "readonly", read)
  return all
    .filter((copy) => !status || copy.status === status)
    .sort((one, other) => String(one.submitted_at).localeCompare(String(other.submitted_at)))
}

/** La copie mise à jour ; son identifiant ne change jamais. */
export const updateCopy = (key: string, id: string, patch: Partial<StoredCopy>): Promise<StoredCopy> =>
  inTransaction(key, ["copies"], "readwrite", async (stores) => {
    const current: StoredCopy | undefined = await asPromise(stores("copies").get(id))
    if (!current) throw new OfflineStoreError("not_found", `Copie ${id} absente`)
    const next = { ...current, ...patch, client_copy_id: current.client_copy_id }
    await asPromise(stores("copies").put(next))
    return next
  })

export const deleteCopy = (key: string, id: string): Promise<void> =>
  inTransaction(key, ["copies"], "readwrite", (stores) => asPromise(stores("copies").delete(id)))

/**
 * Vide ce que Lnclass garde pour la clé : les pages, puis la base. keepQueue : la base reste, réduite aux copies en attente (jamais
 * envoyées sous une autre clé). Chaque étape est tentée ; la première erreur remonte ensuite, avec toutes les autres.
 */
export async function purgeKey(key: string, { keepQueue = false }: { keepQueue?: boolean } = {}): Promise<void> {
  assertKey(key)
  const errors = await failuresOf([
    async () => {
      if (globalThis.caches) await caches.delete(`${PAGES_CACHE_PREFIX}${key}`)
    },
    () => (keepQueue ? keepPendingOnly(key) : deleteDatabase(key)),
  ])
  if (errors.length > 0) throw failed("purge_failed", errors)
}

const keepPendingOnly = (key: string): Promise<void> =>
  inTransaction(key, ["packs", "copies"], "readwrite", async (stores) => {
    await asPromise(stores("packs").clear())
    const all: StoredCopy[] = await asPromise(stores("copies").getAll())
    const done = all.filter(({ status }) => status !== "pending")
    await Promise.all(done.map((copy) => asPromise(stores("copies").delete(copy.client_copy_id))))
  })

async function deleteDatabase(key: string): Promise<void> {
  await asPromise(factory().deleteDatabase(`${DB_PREFIX}${key}`))
}

type Step = () => Promise<unknown>
const beforePurge = new Set<Step>()

/** Une étape à jouer avant une purge (l'envoi de la file avant la déconnexion) ; rend de quoi se désinscrire. */
export function registerBeforePurge(step: Step): () => void {
  const entry: Step = () => step()
  beforePurge.add(entry)
  return () => void beforePurge.delete(entry)
}

/** Joue toutes les étapes dans l'ordre ; si l'une échoue, les autres tournent quand même, puis l'erreur remonte. */
export async function runBeforePurge(): Promise<void> {
  const errors = await failuresOf([...beforePurge])
  if (errors.length > 0) throw failed("before_purge", errors)
}

async function failuresOf(steps: readonly Step[]): Promise<unknown[]> {
  const results = await Promise.allSettled(steps.map((step) => step()))
  return results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []))
}
