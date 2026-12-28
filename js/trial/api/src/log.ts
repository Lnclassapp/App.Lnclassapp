import pg from "pg"

export type Log = (entry: Record<string, unknown>) => void
export const logToConsole: Log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }))

/** PostgreSQL recopie parfois la valeur refusée dans son message : on n'en garde que le code. */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof pg.DatabaseError)
    return { error: "database", code: error.code, constraint: error.constraint, routine: error.routine }
  if (error instanceof Error) return { error: error.name, message: error.message, stack: error.stack?.split("\n").slice(1, 4).join(" |") }
  return { error: typeof error }
}
