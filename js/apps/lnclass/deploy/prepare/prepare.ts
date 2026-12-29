// Prépare la base une seule fois : schéma, données fictives, accès, puis la marque « prête », dans UNE transaction.
// Coupée au milieu, la base revient vide et le passage suivant recommence ; une base déjà prête n'est jamais touchée.
// Une base qui a des tables sans cette marque n'est pas à nous, et une base prête sur un autre schéma ne va pas à ce code :
// dans les deux cas on refuse, sans rien écrire.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { config } from "#server/config.ts"
import { DiskService } from "#server/infrastructure/shared/storage-service.ts"
import { type Access, openAccounts, renewAccounts } from "./accesses.ts"
import { type JoinedFile, readTables, shiftedDays, type Table, transform } from "./reference.ts"
import { REFERENCE_INSTANT } from "./rules.ts"

const SCHEMA = join(import.meta.dirname, "../../../../packages/db/src/generated/schema.sql")
/** Deux préparations en même temps : la seconde attend, puis trouve la base prête. */
const LOCK = 4_242_026
const ROWS_PER_QUERY = 500

export type Prepared =
  | { readonly status: "prepared"; readonly accesses: Access[]; readonly rows: number; readonly files: number; readonly days: number }
  | { readonly status: "renewed"; readonly accesses: Access[] }
  | { readonly status: "ready" }

type Options = {
  now?: Date
  renew?: boolean
  /** Entre deux étapes, avant la validation : un test y coupe la préparation. */
  onStep?: (step: "schema" | "data" | "keys" | "files") => Promise<void> | void
}

export async function prepare(url: string, { now = new Date(), renew = false, onStep = () => {} }: Options = {}): Promise<Prepared> {
  const client = new pg.Client({ connectionString: url })
  // Sans écoute, une base coupée pendant un calcul arrêterait le processus avant le message d'erreur ; la requête suivante, elle, échoue.
  client.on("error", () => {})
  await client.connect()
  try {
    await client.query("BEGIN")
    const done = await work(client, { now, renew, onStep })
    await client.query("COMMIT")
    return done
  } catch (error) {
    // La base annule d'elle-même si la connexion est perdue : l'erreur d'origine reste la bonne.
    await client.query("ROLLBACK").catch(() => {})
    throw error
  } finally {
    await client.end()
  }
}

async function work(client: pg.Client, { now, renew, onStep }: Required<Options>): Promise<Prepared> {
  await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK])
  const schema = readFileSync(SCHEMA, "utf8")
  const version = createHash("sha256").update(schema).digest("hex")

  const preparedWith = await marker(client)
  if (preparedWith !== null) {
    // Rien ne porte ici une base d'un schéma à l'autre : l'application neuve casserait sur l'ancien, à la première colonne absente.
    if (preparedWith !== version)
      throw new Error(
        "schema.sql a changé depuis la préparation de cette base. Rien n'a été écrit, les comptes et les codes sont intacts. " +
          "Remettez la REVISION précédente, ou repartez d'une base neuve (README, « Quand le schéma de la base change »)",
      )
    return renew ? { status: "renewed", accesses: await renewAccounts(client) } : { status: "ready" }
  }
  await refuseForeignDatabase(client)

  // Les clés étrangères viennent après les lignes : l'ordre des tables ne compte plus.
  const keysAt = schema.search(/^ALTER TABLE ONLY [^\n]+\n\s+ADD CONSTRAINT \S+ FOREIGN KEY/m)
  if (keysAt < 0) throw new Error("schema.sql : clés étrangères introuvables")
  await client.query(schema.slice(0, keysAt))
  await onStep("schema")

  const { tables, files } = await transform(readTables(), now)
  for (const table of tables) await insert(client, table)
  await advanceSequences(client)
  await moveRunningSessions(client, now)
  const accesses = await openAccounts(client)
  await onStep("data")

  await client.query(schema.slice(keysAt))
  await onStep("keys")

  await store(files)
  await onStep("files")

  await client.query("CREATE SCHEMA preparation")
  await client.query("CREATE TABLE preparation.done (schema_sha256 text NOT NULL, prepared_at timestamptz NOT NULL)")
  await client.query("INSERT INTO preparation.done VALUES ($1, $2)", [version, now])
  const rows = tables.reduce((sum, table) => sum + table.rows.length, 0)
  return { status: "prepared", accesses, rows, files: files.length, days: shiftedDays(now) }
}

/** L'empreinte du schéma chargé, ou null si la préparation n'est pas allée au bout. */
async function marker(client: pg.Client): Promise<string | null> {
  const { rows } = await client.query<{ found: boolean }>("SELECT to_regclass('preparation.done') IS NOT NULL AS found")
  if (!rows[0]?.found) return null
  const done = await client.query<{ schema_sha256: string }>("SELECT schema_sha256 FROM preparation.done")
  return done.rows[0]?.schema_sha256 ?? null
}

async function refuseForeignDatabase(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT n.nspname || '.' || c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S') AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_' ORDER BY 1 LIMIT 1`,
  )
  if (rows[0]) throw new Error(`cette base a déjà des tables (${rows[0].name}) sans la marque de la préparation : rien n'a été écrit`)
}

/** Une colonne absente de toutes les lignes prend la valeur par défaut de la base : c'est ainsi que les liens sont tirés. */
async function insert(client: pg.Client, { name, rows }: Table): Promise<void> {
  const table = `public.${pg.escapeIdentifier(name)}`
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].map((column) => pg.escapeIdentifier(column)).join(", ")
  for (let start = 0; start < rows.length; start += ROWS_PER_QUERY)
    await client.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [
      JSON.stringify(rows.slice(start, start + ROWS_PER_QUERY)),
    ])
}

/** Les lignes gardent leur numéro : chaque compteur repart après le plus grand. */
async function advanceSequences(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ table: string; column: string; sequence: string }>(
    `SELECT format('%I.%I', table_schema, table_name) AS table, format('%I', column_name) AS column,
            pg_get_serial_sequence(format('%I.%I', table_schema, table_name), column_name) AS sequence
     FROM information_schema.columns WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`,
  )
  for (const { table, column, sequence } of rows)
    await client.query(`SELECT setval($1, max(${column})) FROM ${table} HAVING max(${column}) IS NOT NULL`, [sequence])
}

/**
 * Les séances en cours à l'instant de la référence le sont encore : elles ont commencé il y a une demi-heure et durent un jour,
 * pour que le porteur ait le temps de les ouvrir. Leurs messages et leurs copies suivent.
 */
async function moveRunningSessions(client: pg.Client, now: Date): Promise<void> {
  const today = new Date(Date.parse(REFERENCE_INSTANT) + shiftedDays(now) * 86_400_000)
  const { rows } = await client.query<{ id: string }>(
    `UPDATE public.study_room_sessions SET starts_at = $2::timestamptz AT TIME ZONE 'UTC' - interval '30 minutes',
                                           ends_at = $2::timestamptz AT TIME ZONE 'UTC' + interval '1 day'
     WHERE closed_at IS NULL AND starts_at <= $1::timestamptz AT TIME ZONE 'UTC' AND ends_at > $1::timestamptz AT TIME ZONE 'UTC'
     RETURNING id::text`,
    [today, now],
  )
  const ids = [rows.map(({ id }) => id)]
  await client.query(
    `UPDATE public.study_room_posts p SET created_at = s.starts_at + interval '1 minute', updated_at = s.starts_at + interval '1 minute'
     FROM public.study_room_sessions s WHERE s.id = p.study_room_session_id AND s.id = ANY($1::bigint[])`,
    ids,
  )
  await client.query(
    `UPDATE public.study_room_copies c SET saved_at = s.starts_at + interval '20 minutes'
     FROM public.study_room_sessions s WHERE s.id = c.study_room_session_id AND s.id = ANY($1::bigint[])`,
    ids,
  )
}

/** Avant la validation : si l'écriture échoue, la base reste vide. Des fichiers en trop après une coupure ne gênent personne. */
async function store(files: readonly JoinedFile[]): Promise<void> {
  const { storage } = config()
  if (storage.bucket) throw new Error("la préparation range les fichiers sur le disque : ACTIVE_STORAGE_SERVICE=local attendu")
  const disk = new DiskService(storage)
  for (const { key, bytes } of files) await disk.upload(key, bytes)
}
