import type { DB } from "../src/generated/schema.ts"
import { db, transaction } from "../src/index.ts"
import { create } from "../src/testing/index.ts"

export type Values = Record<string, unknown>
type Table = keyof DB

/** Comme create, mais laisse écrire ce que les types refusent : c'est la base qu'on éprouve. */
export const make = <T extends Table>(table: T, values: Values = {}) => create(table, values as never)

export const change = (table: Table, id: number, values: Values) =>
  db()
    .updateTable(table as "users")
    .set(values as never)
    .where("id", "=", id)
    .executeTakeFirstOrThrow()

export const remove = (table: Table, id: number) =>
  db()
    .deleteFrom(table as "users")
    .where("id", "=", id)
    .executeTakeFirstOrThrow()

/**
 * Ce que la base répond à une écriture : « 23514 nom_de_la_contrainte », « 23502 colonne », ou « acceptée ».
 * Le point de reprise annule l'écriture refusée et laisse la suite du test écrire.
 */
export async function answer(write: () => Promise<unknown>): Promise<string> {
  try {
    await transaction(write, { requiresNew: true })
    return "acceptée"
  } catch (error) {
    const { code, constraint, column } = error as { code?: string; constraint?: string; column?: string }
    if (!code) throw error
    // PostgreSQL 18 nomme 23001 le refus d'un RESTRICT, les versions d'avant 23503.
    return [code === "23001" ? "23503" : code, constraint ?? column].filter(Boolean).join(" ")
  }
}
