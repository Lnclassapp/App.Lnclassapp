import pg from "pg"
import { type Config, config } from "#server/config.ts"

type Level = Config["logLevel"]
type Entry = Record<string, unknown>
const LEVELS: readonly Level[] = ["debug", "info", "warn", "error"]

/** Filtre de Rails (filter_parameter_logging.rb) : ni contact, ni code, ni jeton, ni note d'entretien dans un journal. */
const FILTERED =
  /phone|revision_attempt|passw|contact|email|secret|token|_key|crypt|salt|certificate|otp|ssn|cvv|cvc|pin|code|notes|^(?:endpoint|p256dh|auth)$/i

export function filterParameters(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(filterParameters)
  if (typeof value !== "object" || value === null || value instanceof Date) return value
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, FILTERED.test(key) ? "[FILTERED]" : filterParameters(child)]))
}

type Sink = (line: string) => void
let sink: Sink | null = null
/** Pour un test : reçoit les lignes ; null rétablit la sortie standard. */
export const captureLogs = (next: Sink | null): void => {
  sink = next
}

function write(level: Level, event: string, entry: Entry): void {
  if (LEVELS.indexOf(level) < LEVELS.indexOf(config().logLevel)) return
  const line = JSON.stringify({ at: new Date().toISOString(), level, event, ...(filterParameters(entry) as Entry) })
  if (sink) sink(line)
  else if (config().environment !== "test") console.log(line)
}

/** Une ligne JSON par fait. Jamais un texte d'élève, une adresse IP ni une adresse complète : le modèle de la route suffit. */
export const log = {
  debug: (event: string, entry: Entry = {}): void => write("debug", event, entry),
  info: (event: string, entry: Entry = {}): void => write("info", event, entry),
  warn: (event: string, entry: Entry = {}): void => write("warn", event, entry),
  error: (event: string, entry: Entry = {}): void => write("error", event, entry),
}

/** PostgreSQL recopie parfois la valeur refusée dans son message : on n'en garde que le code. */
export function describeError(error: unknown): Entry {
  if (error instanceof pg.DatabaseError)
    return { error: "database", sqlstate: error.code, constraint: error.constraint, table: error.table, routine: error.routine }
  if (error instanceof Error)
    return {
      error: error.name,
      message: error.message,
      stack: error.stack
        ?.split("\n")
        .slice(1, 6)
        .map((line) => line.trim()),
    }
  return { error: typeof error }
}
