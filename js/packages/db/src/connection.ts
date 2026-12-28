import { Kysely, PostgresDialect } from "kysely"
import pg from "pg"
import type { DB } from "./generated/schema.ts"

// Rails écrit des « timestamp without time zone » en UTC : le pilote les lirait et les écrirait en heure locale.
const parseTimestamp = (value: string): Date => new Date(`${value.replace(" ", "T")}Z`)
const parseArray = (item: (value: string) => unknown) => (value: string) =>
  value === "{}"
    ? []
    : value
        .slice(1, -1)
        .split(",")
        .map((entry) => (entry === "NULL" ? null : item(entry)))

const PARSERS: Record<number, (value: string) => unknown> = {
  20: Number, // int8 : nos identifiants restent loin de 2^53
  1700: Number, // numeric : 4 décimales au plus dans le schéma
  1016: parseArray(Number),
  1082: (value) => value, // date : « 2026-12-28 »
  1114: parseTimestamp,
}

const types: pg.CustomTypesConfig = {
  getTypeParser: (oid: number, format?: "text" | "binary") => PARSERS[oid] ?? pg.types.getTypeParser(oid, format),
}
pg.defaults.parseInputDatesAsUTC = true

export function connect(url: string, options: { max?: number; onIdleError?: (error: Error) => void } = {}): Kysely<DB> {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.max ?? 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15_000,
    options: "-c timezone=UTC",
    types,
  })
  // Sans écouteur, une connexion au repos coupée par la base arrête tout le processus.
  pool.on("error", options.onIdleError ?? ((error) => console.error("connexion à la base perdue", error.message)))
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) })
}
