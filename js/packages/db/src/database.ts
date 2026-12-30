import { AsyncLocalStorage } from "node:async_hooks"
import { type Kysely, type RawBuilder, sql, type Transaction } from "kysely"
import { type ConnectionOptions, connect } from "./connection.ts"
import type { DB } from "./generated/schema.ts"

export type Db = Kysely<DB>

type Scope = { trx: Transaction<DB>; joinable: boolean; afterCommit: (() => Promise<void> | void)[] }

const scope = new AsyncLocalStorage<Scope>()
/** Le pool choisi autour d'un appel ; absent, celui du web. */
const chosen = new AsyncLocalStorage<Db>()
let root: Db | null = null
let savepoints = 0

export function configureDatabase(url: string, options: ConnectionOptions = {}): Db {
  root = connect(url, options)
  return root
}

export async function closeDatabase(): Promise<void> {
  await root?.destroy()
  root = null
}

function pool(): Db {
  const current = chosen.getStore() ?? root
  if (!current) throw new Error("base non configurée : appeler configureDatabase d'abord")
  return current
}

/** Un second pool vers la même base, avec ses propres limites : db() et transaction() s'en servent dans le bloc de `use`. */
export function openPool(url: string, options: ConnectionOptions): { use<T>(block: () => Promise<T>): Promise<T>; close(): Promise<void> } {
  const other = connect(url, options)
  return { use: (block) => chosen.run(other, block), close: () => other.destroy() }
}

/** La base courante : celle de la transaction ouverte autour de l'appel, sinon le pool. Comme ActiveRecord, un repository ne reçoit rien. */
export function db(): Db {
  return scope.getStore()?.trx ?? pool()
}

/** ActiveRecord::Base.transaction : imbriquée, elle rejoint la transaction ouverte ; requiresNew pose un point de sauvegarde. */
export async function transaction<T>(block: () => Promise<T>, options: { requiresNew?: boolean } = {}): Promise<T> {
  const current = scope.getStore()
  if (!current) return outermost(block)
  if (current.joinable && !options.requiresNew) return block()
  return savepoint(current, block)
}

/** Joue le bloc après la validation de la transaction ouverte, ou tout de suite s'il n'y en a pas (after_commit). */
export async function afterCommit(block: () => Promise<void> | void): Promise<void> {
  const current = scope.getStore()
  if (current?.joinable) current.afterCommit.push(block)
  else await block()
}

/** Pour les tests : tout est annulé à la fin, et une transaction du code y devient un point de sauvegarde. */
export async function rollbackAfter<T>(block: () => Promise<T>): Promise<T> {
  const controlled = await pool().startTransaction().execute()
  try {
    return await scope.run({ trx: controlled, joinable: false, afterCommit: [] }, block)
  } finally {
    await controlled.rollback().execute()
  }
}

async function outermost<T>(block: () => Promise<T>): Promise<T> {
  const hooks: Scope["afterCommit"] = []
  const value = await pool()
    .transaction()
    .execute((trx) => scope.run({ trx, joinable: true, afterCommit: hooks }, block))
  for (const hook of hooks) await hook()
  return value
}

async function savepoint<T>(current: Scope, block: () => Promise<T>): Promise<T> {
  const name = sql.id(`sp_${++savepoints}`)
  const hooks: Scope["afterCommit"] = []
  await sql`SAVEPOINT ${name}`.execute(current.trx)
  let value: T
  try {
    value = await scope.run({ trx: current.trx, joinable: true, afterCommit: hooks }, block)
  } catch (error) {
    await sql`ROLLBACK TO SAVEPOINT ${name}`.execute(current.trx)
    throw error
  }
  await sql`RELEASE SAVEPOINT ${name}`.execute(current.trx)
  if (current.joinable) current.afterCommit.push(...hooks)
  else for (const hook of hooks) await hook()
  return value
}

/** Une valeur pour une colonne jsonb : pg enverrait un tableau JavaScript comme un tableau PostgreSQL. */
export const jsonb = <T>(value: T): RawBuilder<T> => sql<T>`${JSON.stringify(value)}::jsonb`
