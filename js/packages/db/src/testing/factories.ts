import { randomUUID } from "node:crypto"
import type { Insertable, Selectable } from "kysely"
import { db } from "../database.ts"
import metadata from "../generated/metadata.json" with { type: "json" }
import type { DB } from "../generated/schema.ts"
import { DEFAULTS } from "./defaults.ts"

type Column = { column: string; udt: string; required: boolean; parent: string | null; length: number | null; first: string | null }
type Table = keyof DB
type Attributes = Record<string, unknown>

let sequence = 0
/** Un numéro neuf à chaque appel, pour les valeurs uniques. */
export const nextNumber = (): number => ++sequence

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
const publicId = (): string => Array.from({ length: 14 }, () => BASE58[Math.floor(Math.random() * 58)]).join("")

function placeholder({ column, udt, length, first }: Column): unknown {
  if (first !== null) return first
  if (column === "public_id") return publicId()
  if (udt === "varchar" || udt === "text") return `${column}-${nextNumber()}`.slice(0, length ?? 200)
  if (udt === "timestamp") return new Date("2026-11-02T08:00:00.000Z")
  if (udt === "date") return "2026-11-02"
  if (udt === "bool") return false
  if (udt === "bytea") return Buffer.from(`octets-${nextNumber()}`)
  if (udt === "uuid") return randomUUID()
  if (udt === "jsonb") return "{}"
  if (udt.startsWith("_")) return []
  if (column === "key_hash") return nextNumber()
  return 1
}

/**
 * Crée une ligne valide : les colonnes obligatoires absentes reçoivent une valeur, les parents obligatoires sont créés.
 * Une valeur jsonb s'écrit avec jsonb(). Tout ce qui compte pour le test se donne dans attributes.
 */
export async function create<T extends Table>(table: T, attributes: Partial<Insertable<DB[T]>> = {}): Promise<Selectable<DB[T]>> {
  const given: Attributes = { ...attributes }
  const values: Attributes = { ...(await DEFAULTS[table]?.(given)), ...given }
  for (const column of (metadata as unknown as Record<string, Column[]>)[table] ?? []) {
    if (!column.required || column.column in values) continue
    values[column.column] = column.parent ? (await create(column.parent as "users")).id : placeholder(column)
  }
  const row = await db()
    .insertInto(table)
    .values(values as never)
    .returningAll()
    .executeTakeFirstOrThrow()
  return row as Selectable<DB[T]>
}
