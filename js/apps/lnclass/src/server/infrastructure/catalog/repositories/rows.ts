import { db, sql } from "@lnclass/db"
import { isBlank, parameterize } from "@lnclass/domain/catalog/entities/ruby-text"
import type { RawBuilder } from "kysely"

/** Ce que les dépôts du catalogue partagent : slug figé, passage d'un état de publication à un autre, comptes de suppression. */

/** Le nom du modèle remplace le slug vide d'un nom sans lettre latine (« π ») : course, course-2… */
const ELEMENTS = { courses: "course", levels: "level", series: "series", materials: "material" } as const

/** Slug figé à la création (HasFrozenSlug) : pris, il reçoit le premier suffixe libre à partir de 2. */
export async function frozenSlug(table: keyof typeof ELEMENTS, name: string): Promise<string> {
  if (isBlank(name)) throw new RangeError(`${table} : slug impossible sans nom`)
  const base = parameterize(name) || ELEMENTS[table]
  let candidate = base
  for (let suffix = 2; await isTaken(table, candidate); suffix++) candidate = `${base}-${suffix}`
  return candidate
}

const isTaken = async (table: keyof typeof ELEMENTS, slug: string): Promise<boolean> =>
  (await db().selectFrom(table).select("slug").where("slug", "=", slug).executeTakeFirst()) !== undefined

/** Une colonne obligatoire : le use case a déjà refusé une entité incomplète. */
export function required<Value>(value: Value | null): Value {
  if (value === null) throw new RangeError("valeur obligatoire absente")
  return value
}

/** La première publication pose published_at ; l'archivage pose archived_at (ADR-0035). */
export async function transitionContent(
  table: "courses" | "essentials",
  { id, to, at }: { id: number; to: string; at: Date },
): Promise<void> {
  if (to === "published")
    await sql`UPDATE ${sql.table(table)} SET status = 'published', published_at = COALESCE(published_at, ${at}), archived_at = NULL,
              updated_at = ${at} WHERE id = ${id}`.execute(db())
  else if (to === "archived")
    await db().updateTable(table).set({ status: "archived", archived_at: at, updated_at: at }).where("id", "=", id).execute()
  else throw new RangeError(`transition impossible vers ${JSON.stringify(to)}`)
}

/** Joue une écriture. → le nombre de lignes touchées */
export const affected = async (statement: RawBuilder<unknown>): Promise<number> =>
  Number((await statement.execute(db())).numAffectedRows ?? 0)

/** « = ANY » admet une liste vide et ne compte que pour un paramètre. */
export const anyOf = (ids: readonly number[]): RawBuilder<unknown> => sql`ANY(${ids}::bigint[])`
