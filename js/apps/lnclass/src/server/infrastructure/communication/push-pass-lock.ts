import { db, sql } from "@lnclass/db"

/**
 * Un seul passage d'envoi à la fois, même si la file en lance un second (deux serveurs, passage plus long que son délai) : il
 * enverrait les mêmes notifications. Le verrou vit dans sa propre transaction ; le passage écrit hors d'elle, pour que chaque envoi
 * noté le reste même si la suite échoue. null : un autre passage est en cours.
 */
export async function withPushPassLock<T>(pass: () => Promise<T>): Promise<T | null> {
  const current = db()
  const guarded = async (holder: typeof current): Promise<T | null> => {
    const { rows } = await sql<{ taken: boolean }>`SELECT pg_try_advisory_xact_lock(hashtext('push_pass')) AS taken`.execute(holder)
    return rows[0]?.taken ? pass() : null
  }
  return current.isTransaction ? guarded(current) : current.transaction().execute(guarded)
}
