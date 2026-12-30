import { spawn } from "node:child_process"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { text } from "node:stream/consumers"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import pg from "pg"
import type { Report } from "../src/report.ts"
import { createTables } from "./schema.ts"

const SERVER = process.env.DATABASE_URL ?? "postgresql://trial:trial@127.0.0.1:5432/postgres"
const TABLES = [
  "users",
  "sessions",
  "totp_credentials",
  "billing_activation_cards",
  "analytics_weekly_actives",
  "study_room_sessions",
  "study_room_participations",
  "study_room_copies",
]
export const urlOf = (database: string): string => Object.assign(new URL(SERVER), { pathname: `/${database}` }).href

const VECTORS = new URL("../../../packages/rails-compat/test/rails/vectors.json", import.meta.url)
type Stored = { clear: string; stored: string }
type RailsValues = {
  encryption: { primary_key: string; deterministic_key: string; key_derivation_salt: string }
  active_record: Record<"card" | "totp" | "binary" | "long", Stored>
}
/** Chiffrés par le vrai Rails, avec des clés factices. */
export const rails = JSON.parse(readFileSync(VECTORS, "utf8")) as RailsValues
const { primary_key, deterministic_key, key_derivation_salt } = rails.encryption
export const encryption = JSON.stringify({ primary_key: [primary_key], deterministic_key, key_derivation_salt })
const secrets = { primaryKey: primary_key, deterministicKey: deterministic_key, keyDerivationSalt: key_derivation_salt }
export const { deterministic, randomized } = activeRecordEncryption(secrets)
/** La clé des cartes, avec un IV au hasard : se lit, mais ne se retrouverait pas par égalité. */
export const cardWithRandomIv = activeRecordEncryption({ ...secrets, primaryKey: deterministic_key }).randomized

export type Database = {
  name: string
  url: string
  query: (sql: string, values?: unknown[]) => Promise<pg.QueryResult>
  drop: () => Promise<void>
}

export const createDatabase = async (name: string): Promise<Database> => {
  const admin = async (...statements: string[]): Promise<void> => {
    const client = new pg.Client({ connectionString: SERVER })
    await client.connect()
    for (const statement of statements) await client.query(statement)
    await client.end()
  }
  await admin(`drop database if exists ${name} with (force)`, `create database ${name}`)
  const client = new pg.Client({ connectionString: urlOf(name) })
  await client.connect()
  await client.query(createTables(TABLES))
  return {
    name,
    url: urlOf(name),
    query: (sql, values) => client.query(sql, values),
    async drop() {
      await client.end()
      await admin(`drop database ${name}`)
    },
  }
}

/** Tout ce qui est planté dans la base ou l'environnement et ne doit jamais ressortir. */
export const planted = new Set([primary_key, deterministic_key, key_derivation_salt])
const plant = <Value extends string>(value: Value): Value => {
  planted.add(value)
  return value
}

let serial = 0
export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const ago = (ms: number): string => new Date(Date.now() - ms).toISOString()
export const PIN = `$2a$12$${"Abcdefghijklmnopqrstu/".padEnd(53, "x")}`

export const addUser = async ({ query }: Database, { role = "student", pin = PIN } = {}): Promise<number> => {
  const { rows } = await query(
    `insert into users (public_id, last_name, first_name, contact, gender, role, team_role, pin_digest, created_at, updated_at)
     values ($1, $2, $3, $4, 'female', $5, $6, $7, now(), now()) returning id::int`,
    [
      plant(`U${String(++serial).padStart(13, "0")}`),
      plant(`NOM-FICTIF-${serial}`),
      plant(`PRENOM-FICTIF-${serial}`),
      plant(`07${String(serial).padStart(8, "0")}`),
      role,
      role === "team" ? "admin" : null,
      plant(pin),
    ],
  )
  return rows[0].id
}

const nextDigest = (): string => (++serial).toString(16).padStart(64, "0")

export const addSession = async (
  { query }: Database,
  user: number,
  {
    agent = null,
    seen = 0,
    created = seen,
    digest = nextDigest(),
  }: { agent?: string | null; seen?: number; created?: number; digest?: string } = {},
): Promise<void> => {
  if (agent) plant(agent)
  await query(
    "insert into sessions (user_id, token_digest, ip_address, user_agent, created_at, last_seen_at) values ($1, $2, $3, $4, $5, $6)",
    [user, plant(digest), plant("203.0.113.7"), agent, ago(created), ago(seen)],
  )
}

export const addCard = async ({ query }: Database, stored: string): Promise<void> => {
  await query(
    `insert into billing_activation_cards (public_id, batch_id, relay_point_id, code, price_xof, valid_until)
     values ($1, 1, 1, $2, 10000, '2027-07-31')`,
    [plant(`C${String(++serial).padStart(13, "0")}`), plant(stored)],
  )
}

export const addTotp = async ({ query }: Database, stored: string): Promise<void> => {
  await query("insert into totp_credentials (user_id, secret, created_at, updated_at) values ($1, $2, now(), now())", [
    ++serial,
    plant(stored),
  ])
}

export type Outcome = { code: number | null; stdout: string; stderr: string; report: Report }

/** Le vrai programme, dans son propre processus : c'est sa sortie complète qu'on surveille. */
export const dryRun = async (env: Record<string, string>): Promise<Outcome> => {
  const main = new URL("../src/main.ts", import.meta.url).pathname
  const child = spawn(process.execPath, [main], { env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "pipe"] })
  const [stdout, stderr, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, "close")])
  return { code, stdout, stderr, report: JSON.parse(stdout) as Report }
}

/** Les textes clairs ou chiffrés retrouvés dans la sortie. Attendu : aucun. */
export const leaks = ({ stdout, stderr }: Outcome, more: readonly string[] = []): string[] =>
  [...planted, ...more].filter((value) => `${stdout}${stderr}`.includes(value))
