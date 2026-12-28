import type { Outcome } from "@lnclass/grader"
import type { PackQuestion, TrialReport } from "@lnclass/trial-contract"
import { type ColumnType, type Generated, Kysely, PostgresDialect } from "kysely"
import pg from "pg"

/** Écrit en texte JSON, relu en objet. */
type Json<T> = ColumnType<T, string, string>

export type Database = {
  students: { public_id: string; first_name: string; contact: string; pin_digest: string }
  sessions: { token_digest: Buffer; student_public_id: string; created_at: Date; last_used_at: Date; revoked_at: Date | null }
  attempts: { key: string; count: number; window_started_at: Date }
  exercises: { public_id: string; title: string; subject: string; published: boolean; questions: Json<PackQuestion[]> }
  lessons: {
    public_id: string
    position: number
    title: string
    subject: string
    level: string
    minutes: number
    html: string
    exercise_public_id: string
  }
  copies: {
    student_public_id: string
    client_copy_id: string
    exercise_public_id: string
    percent: number
    answers: Json<Outcome["answers"]>
    results: Json<Outcome["results"]>
    started_at: Date
    submitted_at: Date
    received_at: Date
  }
  reports: { id: Generated<number>; device_id: string; received_at: Date; report: Json<TrialReport> }
}
export type Db = Kysely<Database>

export const DEFAULT_DATABASE_URL = "postgresql://trial:trial@127.0.0.1:5432/lnclass_trial"

export function connect(url: string, onIdleError: (error: Error) => void): Db {
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000, statement_timeout: 10_000 })
  // Sans écouteur, une connexion au repos coupée par la base arrête tout le processus.
  pool.on("error", onIdleError)
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}
