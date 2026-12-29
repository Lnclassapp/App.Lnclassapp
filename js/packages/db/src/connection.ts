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

export type ConnectionOptions = {
  max?: number
  /** Une requête plus longue est annulée par la base. 15 s : la mesure du web. */
  statementTimeoutMs?: number
  /** L'attente d'une connexion libre, puis l'échec. */
  waitMs?: number
  /** La base a coupé une connexion : dit une fois par connexion. */
  onLost?: (error: Error) => void
}

export function connect(url: string, options: ConnectionOptions = {}): Kysely<DB> {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.max ?? 10,
    connectionTimeoutMillis: options.waitMs ?? 5000,
    statement_timeout: options.statementTimeoutMs ?? 15_000,
    options: "-c timezone=UTC",
    types,
  })
  const onLost = options.onLost ?? ((error) => console.error("connexion à la base perdue", error.message))
  // Sans écouteur, une connexion coupée arrête tout le processus. Le pool n'écoute que celles au repos : chacune a donc le sien, à vie.
  pool.on("connect", (client) => {
    let told = false
    client.on("error", (error) => {
      if (!told) onLost(error)
      told = true
    })
  })
  pool.on("error", () => {}) // déjà dit par la connexion
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) })
}

/** Aucune connexion libre après `waitMs`. Le pilote n'en donne que ce texte. */
export const isPoolExhausted = (error: unknown): boolean =>
  error instanceof Error && error.message === "timeout exceeded when trying to connect"
