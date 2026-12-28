import { sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { RawBuilder } from "kysely"

/** Une liste d'identifiants, vide comprise : `in ()` serait refusé par PostgreSQL. */
export const anyId = (ids: readonly number[]): RawBuilder<number> => sql<number>`ANY(${ids}::bigint[])`
export const anyText = (values: readonly string[]): RawBuilder<string> => sql<string>`ANY(${values}::text[])`

/** « Prénom Nom » ; table : users, ou son alias écrit par le code. */
export const fullName = (table = "users"): RawBuilder<string> =>
  sql<string>`${sql.ref(`${table}.first_name`)} || ' ' || ${sql.ref(`${table}.last_name`)}`

export const countAll = sql<number>`COUNT(*)`.as("count")

/** Lignes { key, count } → clé => nombre. */
export const countsBy = <K>(rows: readonly { key: K; count: number }[]): Map<K, number> =>
  new Map(rows.map(({ key, count }) => [key, count]))

export const sumOf = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

/** L'année scolaire du jour, le défaut de toutes les lectures de l'école. */
export const currentSchoolYear = (): string => SchoolYear.current(toCalendarDate(systemClock.now()))
