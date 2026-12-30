import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type DB, db, sql, transaction } from "@lnclass/db"
import { useTestDatabase as openTestDatabase } from "@lnclass/db/testing"
import type { Selectable } from "kysely"
import { afterAll, beforeAll } from "vitest"
import { config, configure } from "#server/config.ts"

/** Une base neuve pour le fichier de test. */
export function testDatabase(): void {
  let drop: () => Promise<void>
  beforeAll(async () => {
    drop = (await openTestDatabase()).drop
  })
  afterAll(() => drop())
}

/** Un dossier de fichiers neuf pour le fichier de test. */
export function testStorage(): void {
  let root = ""
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "lnclass-storage-"))
    configure({ ...config(), storage: { service: "test", root, bucket: null } })
  })
  afterAll(() => {
    configure(null)
    rmSync(root, { recursive: true, force: true })
  })
}
export async function rows<T extends keyof DB>(table: T): Promise<Selectable<DB[T]>[]> {
  const { rows } = await sql<Selectable<DB[T]>>`SELECT * FROM ${sql.table(table)}`.execute(db())
  return rows
}

/** Une vraie transaction qui a écrit sans valider ; release la valide. À n'utiliser qu'hors d'inRollback, comme race. */
export async function hold<T>(write: () => Promise<T>): Promise<{ release: () => Promise<T> }> {
  let written = (): void => {}
  let open = (): void => {}
  const isWritten = new Promise<void>((resolve) => {
    written = resolve
  })
  const isReleased = new Promise<void>((resolve) => {
    open = resolve
  })
  const holder = transaction(async () => {
    const value = await write()
    written()
    await isReleased
    return value
  })
  await Promise.race([isWritten, holder])
  return {
    release: () => {
      open()
      return holder
    },
  }
}

/** `first` écrit sans valider, `second` part et attend un verrou de la base, puis `first` valide. → le résultat des deux */
export async function race<A, B>(first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const holder = await hold(first)
  const waiter = second()
  waiter.catch(() => {})
  try {
    await untilBlocked()
  } finally {
    await holder.release()
  }
  return [await holder.release(), await waiter]
}

/** Attend qu'une requête soit arrêtée par un verrou. */
export async function untilBlocked(): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { rows } = await sql`SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND state = 'active'`.execute(db())
    if (rows.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error("la seconde transaction n'attend aucun verrou")
}
