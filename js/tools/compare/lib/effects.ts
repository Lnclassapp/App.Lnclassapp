import { setting } from "./settings.ts"

// Les effets d'une requête sur la base, table par table, et leur comparaison entre deux applications.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type Row = Record<string, Json>
export type Update = { id: string; before: Row; after: Row }
export type Change = { added: Row[]; removed: Row[]; updated: Update[] }
export type Tables = Record<string, Change>
/** target : « table.colonne » → table citée ; last : dernier id de la graine, par table. Au-delà, la ligne citée est neuve. */
export type References = { target: ReadonlyMap<string, string>; last: ReadonlyMap<string, number> }

/** Tirés au hasard ou propres à une exécution : deux valeurs différentes mais de même forme se valent. */
const RANDOM = /(^|_)(public_id|token|digest|secret|salt|key|visitor_id|journey_id)$|^(join_|school_)?code$/
const sameShape = (left: Json, right: Json): boolean =>
  typeof left === "string" && typeof right === "string" && left.length === right.length && left.length >= 6
/** Un secret chiffré par ActiveRecord : son texte change à chaque fois. */
const isSealed = (value: Json): boolean => typeof value === "string" && value.startsWith('{"p":"')

const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/
const FROZEN = Date.parse(setting("LNCLASS_FROZEN_NOW"))
/** Même instant à 5 s près. CURRENT_TIMESTAMP rend l'heure réelle de PostgreSQL : elle vaut l'instant figé. */
const sameInstant = (left: Json, right: Json): boolean => {
  if (typeof left !== "string" || typeof right !== "string" || !INSTANT.test(left) || !INSTANT.test(right)) return false
  const [a, b] = [left, right].map((text) => {
    const instant = Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/.test(text) ? text : `${text}Z`)
    return Math.abs(instant - Date.now()) < 300_000 ? FROZEN : instant
  }) as [number, number]
  return Math.abs(a - b) <= 5000
}

export function tableChange(table: string, before: Row[], after: Row[], references: References): Change {
  const previous = new Map(before.filter((row) => row.id !== undefined).map((row) => [String(row.id), row]))
  const updated: Update[] = []
  const added: Row[] = []
  for (const row of after) {
    const old = row.id === undefined ? undefined : previous.get(String(row.id))
    if (!old) {
      added.push(withoutIds(row, table, references))
      continue
    }
    previous.delete(String(row.id))
    const columns = Object.keys(row).filter((column) => JSON.stringify(row[column]) !== JSON.stringify(old[column]))
    updated.push({ id: String(row.id), before: pick(old, columns), after: withoutIds(pick(row, columns), table, references) })
  }
  const removed = before.filter((row) => row.id === undefined || previous.has(String(row.id)))
  return { added, removed, updated }
}

/** L'id d'une ligne neuve ne se compare pas, ni une clé qui la cite : une transaction annulée avance la séquence d'un seul côté. */
const withoutIds = (row: Row, table: string, { target, last }: References): Row =>
  Object.fromEntries(
    Object.entries(row).flatMap(([column, value]) => {
      if (column === "id") return []
      const cited = target.get(`${table}.${column}`)
      return [
        [column, cited && typeof value === "number" && value > (last.get(cited) ?? Number.POSITIVE_INFINITY) ? `${cited} neuve` : value],
      ]
    }),
  )

const pick = (row: Row, columns: readonly string[]): Row => Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))

/** → une phrase par écart ; aucune : les deux applications ont écrit la même chose. */
export function effectDifferences(left: Tables, right: Tables, names: readonly [string, string] = ["Rails", "Node"]): string[] {
  const found: string[] = []
  for (const table of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
    const a = left[table] ?? EMPTY
    const b = right[table] ?? EMPTY
    for (const kind of ["added", "removed"] as const) {
      const [first, second] = [ordered(a[kind]), ordered(b[kind])]
      if (first.length !== second.length) found.push(`${table} : ${VERB[kind]} ${names[0]} ${first.length}, ${names[1]} ${second.length}`)
      for (let index = 0; index < Math.min(first.length, second.length); index++)
        found.push(...columns(`${table} (${VERB[kind]})`, first[index] ?? {}, second[index] ?? {}, names))
    }
    const others = new Map(b.updated.map((update) => [update.id, update]))
    for (const update of a.updated) {
      const other = others.get(update.id)
      others.delete(update.id)
      if (other) found.push(...columns(`${table} #${update.id}`, update.after, other.after, names))
      else found.push(`${table} #${update.id} : modifiée par ${names[0]} seul (${brief(update.after)})`)
    }
    for (const update of others.values()) found.push(`${table} #${update.id} : modifiée par ${names[1]} seul (${brief(update.after)})`)
  }
  return found
}

const EMPTY: Change = { added: [], removed: [], updated: [] }
const VERB = { added: "ajoutées", removed: "effacées" } as const

/** Le même ordre des deux côtés, sans tenir compte des valeurs tirées au hasard. */
const ordered = (rows: readonly Row[]): Row[] =>
  rows
    .map((row) => ({
      row,
      sort: JSON.stringify(
        Object.entries(row)
          .filter(([column]) => !RANDOM.test(column))
          .sort(),
      ),
    }))
    .sort((one, two) => (one.sort < two.sort ? -1 : one.sort > two.sort ? 1 : 0))
    .map(({ row }) => row)

const columns = (where: string, left: Row, right: Row, names: readonly [string, string]): string[] =>
  [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap((column) =>
    valueDifferences(`${where}.${column}`, column, left[column] ?? null, right[column] ?? null, names),
  )

/** Un objet se compare clé par clé, pour ne nommer que ce qui change ; l'ordre des clés ne compte pas. */
export function valueDifferences(where: string, name: string, left: Json, right: Json, names: readonly [string, string]): string[] {
  if (
    JSON.stringify(left) === JSON.stringify(right) ||
    (RANDOM.test(name) && sameShape(left, right)) ||
    (isSealed(left) && isSealed(right)) ||
    sameInstant(left, right)
  )
    return []
  if (Array.isArray(left) && Array.isArray(right) && left.length === right.length)
    return left.flatMap((value, index) => valueDifferences(`${where}[${index}]`, name, value, right[index] ?? null, names))
  if (isObject(left) && isObject(right)) return columns(where, left, right, names)
  return [`${where} : ${names[0]} ${brief(left)}, ${names[1]} ${brief(right)}`]
}
export const isObject = (value: Json): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)

/** Un code à six signes se lit aussi en deux moitiés : « E59-K8W ». */
const named = (value: string, name: string): [string, string][] =>
  value.length === 6
    ? [
        [value, name],
        [`${value.slice(0, 3)}-${value.slice(3)}`, name],
      ]
    : [[value, name]]

/** Les valeurs tirées au hasard pendant cette requête → « ‹table.colonne› » : deux adresses « /sessions/<neuf> » se valent. */
export function hideFresh(tables: Tables): (text: string) => string {
  const fresh = Object.entries(tables).flatMap(([table, { added, updated }]) =>
    [...added, ...updated.map((update) => update.after)].flatMap((row) =>
      Object.entries(row).flatMap(([column, value]): [string, string][] =>
        RANDOM.test(column) && typeof value === "string" && value.length >= 6 ? named(value, `‹${table}.${column}›`) : [],
      ),
    ),
  )
  return (text) => fresh.reduce((shown, [value, name]) => shown.replaceAll(value, name), text)
}

const brief = (value: Json): string => {
  const text = JSON.stringify(value)
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}
