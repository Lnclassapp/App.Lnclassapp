import { createHash } from "node:crypto"
import { db, sql } from "@lnclass/db"

type Lifetime = { expiresInMs?: number }
/** Les parties d'une clé, comme un tableau en Ruby : ["health", "overview", 1]. */
export type CacheKey = string | readonly (string | number | null)[]

/**
 * Le magasin que reçoivent les queries (cache: Rails.cache). Les valeurs passent par JSON : une Date en revient en texte,
 * à l'appelant de la relire.
 */
export interface Cache {
  read<T>(key: CacheKey): Promise<T | null>
  write(key: CacheKey, value: unknown, options?: Lifetime): Promise<void>
  /** La valeur gardée, ou celle du bloc, alors gardée à son tour. */
  fetch<T>(key: CacheKey, options: Lifetime, block: () => Promise<T>): Promise<T>
  delete(key: CacheKey): Promise<void>
}

const PREFIX = "lnclass-js:" // Rails garde les siennes sous « production: » : aucune des deux ne lit l'autre
const ROW_OVERHEAD = 140 // SolidCache::Entry::ESTIMATED_ROW_OVERHEAD
const MAX_AGE_MS = 14 * 86_400_000
const MAX_BYTES = 256 * 1024 * 1024
const EXPIRY_BATCH = 100

const nameOf = (key: CacheKey): string => PREFIX + (typeof key === "string" ? key : key.map((part) => part ?? "").join("/"))
const hashOf = (name: string): string => createHash("sha256").update(name).digest().readBigInt64BE().toString()
const bytes = (text: string): Buffer => Buffer.from(text, "utf8")

/** Une ligne de solid_cache_entries : « échéance en ms (ou rien) | valeur JSON ». */
const encode = (value: unknown, now: number, { expiresInMs }: Lifetime): string =>
  `${expiresInMs === undefined ? "" : now + expiresInMs}|${JSON.stringify(value ?? null)}`

// Les mêmes lectures, faites par PostgreSQL : un compteur s'ajoute en une seule instruction.
const stored = sql<string>`convert_from(solid_cache_entries.value, 'UTF8')`
const isLive = (name: string, now: number) =>
  sql<boolean>`(solid_cache_entries.key = ${bytes(name)} AND (split_part(${stored}, '|', 1) = '' OR split_part(${stored}, '|', 1)::bigint > ${now}))`

async function write(key: CacheKey, value: unknown, options: Lifetime = {}): Promise<void> {
  const name = nameOf(key)
  const content = bytes(encode(value, Date.now(), options))
  const size = bytes(name).length + content.length + ROW_OVERHEAD
  await db()
    .insertInto("solid_cache_entries")
    .values({ key: bytes(name), value: content, key_hash: sql`${hashOf(name)}::bigint`, byte_size: size, created_at: new Date() })
    .onConflict((conflict) => conflict.column("key_hash").doUpdateSet({ key: bytes(name), value: content, byte_size: size }))
    .execute()
  await expireSometimes()
}

async function read<T>(key: CacheKey): Promise<{ value: T } | null> {
  const name = nameOf(key)
  const row = await db()
    .selectFrom("solid_cache_entries")
    .select(stored.as("content"))
    .where("key_hash", "=", sql<number>`${hashOf(name)}::bigint`)
    .where(isLive(name, Date.now()))
    .executeTakeFirst()
  return row ? { value: JSON.parse(row.content.slice(row.content.indexOf("|") + 1)) as T } : null
}

/** Rails.cache, sur la table de Solid Cache. */
export const databaseCache: Cache = {
  read: async <T>(key: CacheKey): Promise<T | null> => (await read<T>(key))?.value ?? null,
  write,
  async fetch<T>(key: CacheKey, options: Lifetime, block: () => Promise<T>): Promise<T> {
    const found = await read<T>(key)
    if (found) return found.value
    const value = await block()
    await write(key, value, options)
    return value
  },
  async delete(key) {
    await db()
      .deleteFrom("solid_cache_entries")
      .where("key_hash", "=", sql<number>`${hashOf(nameOf(key))}::bigint`)
      .execute()
  },
}

/** ActiveSupport::Cache::NullStore : pour un test qui lit en direct. */
export const nullCache: Cache = {
  read: async () => null,
  write: async () => {},
  fetch: (_key, _options, block) => block(),
  delete: async () => {},
}

/**
 * Rails.cache.increment(key, amount, expires_in:) : atomique. L'échéance est celle de la première écriture ; une fois passée,
 * le compteur repart de zéro.
 */
export async function incrementCounter(key: CacheKey, amount: number, { expiresInMs }: Required<Lifetime>): Promise<number> {
  const name = nameOf(key)
  const now = Date.now()
  const fresh = bytes(encode(amount, now, { expiresInMs }))
  const size = bytes(name).length + fresh.length + ROW_OVERHEAD
  const count = sql<number>`split_part(${stored}, '|', 2)::bigint`
  const added = sql<Buffer>`convert_to(split_part(${stored}, '|', 1) || '|' || (${count} + ${amount}::bigint), 'UTF8')`
  const row = await db()
    .insertInto("solid_cache_entries")
    .values({ key: bytes(name), value: fresh, key_hash: sql`${hashOf(name)}::bigint`, byte_size: size, created_at: new Date() })
    .onConflict((conflict) =>
      conflict.column("key_hash").doUpdateSet({
        key: bytes(name),
        value: sql<Buffer>`CASE WHEN ${isLive(name, now)} THEN ${added} ELSE ${fresh} END`,
        byte_size: size,
      }),
    )
    .returning(count.as("count"))
    .executeTakeFirstOrThrow()
  await expireSometimes()
  return Number(row.count)
}

/** SolidCache::Store::Expiry : une écriture sur cinquante efface cent lignes, si elles ont plus de deux semaines ou si la table déborde. */
async function expireSometimes(): Promise<void> {
  if (Math.random() < 2 / EXPIRY_BATCH) await expireCache()
}

export async function expireCache(): Promise<void> {
  const { rows } = await sql<{ size: number | null }>`SELECT sum(byte_size)::bigint AS size FROM solid_cache_entries`.execute(db())
  const oldest = db().selectFrom("solid_cache_entries").select("id").orderBy("id").limit(EXPIRY_BATCH)
  const isFull = (rows[0]?.size ?? 0) > MAX_BYTES
  const candidates = isFull ? oldest : oldest.where("created_at", "<", new Date(Date.now() - MAX_AGE_MS))
  await db().deleteFrom("solid_cache_entries").where("id", "in", candidates).execute()
}
