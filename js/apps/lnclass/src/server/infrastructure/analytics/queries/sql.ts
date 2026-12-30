import { db, sql, transaction } from "@lnclass/db"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import type { Cache } from "./cache.ts"

const ROLES = { students: "student", teachers: "teacher" } as const
const CACHE_TTL_MS = 10 * 60_000

export type Population = keyof typeof ROLES
export type PlaceFilter = { schoolId: number | null; classroomId: number | null }

const day = (value: CalendarDate): RawBuilder<CalendarDate> => sql<CalendarDate>`${value}::date`

/** Briques SQL communes des lectures de l'entonnoir et du Cockpit. */
export const Sql = {
  ROLES,
  CACHE_TTL_MS,
  day,

  /** JIT coupé : ces requêtes ont un coût estimé élevé mais sont brèves, la compilation coûtait 0,5 s à chaque première exécution. */
  rows<T>(query: RawBuilder<T>): Promise<T[]> {
    return transaction(async () => {
      await sql`SET LOCAL jit = off`.execute(db())
      return (await query.execute(db())).rows
    })
  },

  /** Garde le résultat 10 minutes ; `key` doit porter tous les filtres et le jour courant. */
  cached<T>(cache: Cache, key: readonly unknown[], load: () => Promise<T>): Promise<T> {
    return cache.fetch(["analytics", ...key], CACHE_TTL_MS, load)
  },

  roleFor(population: Population): "student" | "teacher" {
    if (!Object.hasOwn(ROLES, population)) throw new Error(`population inconnue : ${String(population)}`)
    return ROLES[population]
  },

  /** Filtres établissement et classe ; la classe ne joue que si l'établissement est donné. */
  scope({ schoolId, classroomId }: PlaceFilter): RawBuilder<unknown> {
    if (schoolId === null) return sql``
    const school = sql` AND school_id = ${schoolId}`
    return classroomId === null ? school : sql`${school} AND classroom_id = ${classroomId}`
  },

  /** Jours clos dans analytics_daily_counts (≤ dernier jour agrégé), jours suivants dans analytics_events. Colonnes : name, day, events, source. */
  countsCte({ names, from, to }: { names: string[]; from: CalendarDate; to: CalendarDate }): RawBuilder<unknown> {
    return sql`
      rolled AS (SELECT COALESCE(MAX(day), DATE '0001-01-01') AS d FROM analytics_daily_counts),
      c AS (
        SELECT name, day, events::bigint AS events, source FROM analytics_daily_counts, rolled
          WHERE name = ANY(${names}) AND day BETWEEN ${day(from)} AND ${day(to)} AND day <= rolled.d
        UNION ALL
        SELECT name, occurred_on, 1, properties->>'source' FROM analytics_events, rolled
          WHERE name = ANY(${names}) AND occurred_on BETWEEN ${day(from)} AND ${day(to)} AND occurred_on > rolled.d
      )`
  },
}
