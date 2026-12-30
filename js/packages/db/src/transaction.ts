import pg from "pg"
import { transaction } from "./database.ts"

const UNIQUE_VIOLATION = "23505"
// 23001 : PostgreSQL 18 nomme ainsi le refus d'une clé étrangère RESTRICT.
const BROKEN_REFERENCES: ReadonlySet<string | undefined> = new Set(["23503", "23001"])
// Les refus que Rails traduit en « conflict » : contraintes, verrou attendu trop longtemps, valeur hors plage.
// Le nom de Rails, écrit dans le rapport d'import : les deux applications disent la même chose.
const WRITE_FAILURES: ReadonlyMap<string | undefined, string> = new Map([
  [UNIQUE_VIOLATION, "ActiveRecord::RecordNotUnique"],
  ["23502", "ActiveRecord::NotNullViolation"],
  ["23503", "ActiveRecord::InvalidForeignKey"],
  ["23514", "ActiveRecord::CheckViolation"],
  ["55P03", "ActiveRecord::LockWaitTimeout"],
  ["22003", "ActiveRecord::RangeError"],
])

type WriteFailure = { ok: false; code: "conflict"; errors: Record<string, string[]> }

export const isUniqueViolation = (error: unknown): error is pg.DatabaseError =>
  error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION
export const isForeignKeyViolation = (error: unknown): error is pg.DatabaseError =>
  error instanceof pg.DatabaseError && BROKEN_REFERENCES.has(error.code)
export const isWriteFailure = (error: unknown): error is pg.DatabaseError =>
  error instanceof pg.DatabaseError && WRITE_FAILURES.has(error.code)

/**
 * Écrit sous un point de sauvegarde. Une autre requête a créé l'enfant ou supprimé le parent au même instant : la clé étrangère
 * refuse, rien n'est écrit et `refusal` est rendu.
 */
export async function refusingBrokenReference<T, R>(refusal: R, write: () => Promise<T>): Promise<T | R> {
  try {
    return await transaction(write, { requiresNew: true })
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error
    return refusal
  }
}

async function attemptWithCause<T>(block: () => Promise<T>): Promise<{ ok: true; value: T } | WriteFailure> {
  try {
    return { ok: true, value: await transaction(block, { requiresNew: true }) }
  } catch (error) {
    if (!isWriteFailure(error)) throw error
    // Une erreur dérivée (NotDraft) se dit par son propre nom.
    const exception = error.name === "error" ? WRITE_FAILURES.get(error.code) : error.name
    const errors: Record<string, string[]> = {
      base: ["write_failed"],
      cause: [isUniqueViolation(error) ? "collision" : "other"],
      exception: [exception ?? error.name],
    }
    if (error.constraint) errors.constraint = [error.constraint]
    return { ok: false, code: "conflict", errors }
  }
}

/** L'adaptateur de TransactionPort (packages/domain) : `attempt` traduit un refus de la base en conflict. */
export const databaseTransaction = {
  call: <T>(block: () => Promise<T>): Promise<T> => transaction(block),
  attemptWithCause,
  async attempt<T>(block: () => Promise<T>): Promise<{ ok: true; value: T } | WriteFailure> {
    const written = await attemptWithCause(block)
    return written.ok ? written : { ok: false, code: "conflict", errors: { base: ["write_failed"] } }
  },
}
