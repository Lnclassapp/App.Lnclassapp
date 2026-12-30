import type { ClientBase } from "pg"

/** Garde-fou : la copie porte ce nom, jamais la base de production (lnclass_production). */
export const COPY_NAME = /^repet(_|ition)/

export type Rows = Map<string, number>
export const countRows = async (client: ClientBase): Promise<Rows> => {
  const { rows } = await client.query<{ name: string }>(
    "select tablename as name from pg_tables where schemaname = 'public' order by tablename",
  )
  const counts: Rows = new Map()
  for (const { name } of rows) {
    const { rows: counted } = await client.query<{ n: string }>(`select count(*) as n from public.${client.escapeIdentifier(name)}`)
    counts.set(name, Number(counted[0]?.n))
  }
  return counts
}
export const total = (rows: Rows): number => [...rows.values()].reduce((sum, count) => sum + count, 0)

/** Se déconnecter efface une session, et la file de tâches de Rails se vide : partout ailleurs, une table ne perd aucune ligne. */
const MAY_SHRINK = /^(sessions|solid_)/
export const shrunk = (before: Rows, after: Rows): number =>
  [...before].filter(([name, count]) => !MAY_SHRINK.test(name) && (after.get(name) ?? 0) < count).length
