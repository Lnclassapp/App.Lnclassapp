import { existsSync } from "node:fs"
import pg from "pg"
import { type Change, type References, type Row, type Tables, tableChange } from "./effects.ts"
import { dropFiles, fillFiles, sweepFiles } from "./files.ts"
import { databaseUrl, TEMPLATE } from "./settings.ts"

// Dates et grands nombres restent du texte : aucune conversion ne doit cacher un écart.
const connect = async (name: string): Promise<pg.Client> => {
  const client = new pg.Client({ connectionString: databaseUrl(name) })
  await client.connect()
  return client
}

const admin = async (sql: string): Promise<void> => {
  const client = await connect("postgres")
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

const isAlive = (pid: number): boolean => existsSync(`/proc/${pid}`)

/** Files, cache, moteur de tâches et mesures de santé : chaque application a les siens, leurs lignes ne se comparent pas. */
const TECHNICAL = /^(solid_|health_samples$)/

/** Les fichiers qu'une tâche ActiveStorage::PurgeJob effacera, lus dans ses arguments (GlobalID). */
export const purgedBlobs = (job: string): number[] =>
  [...job.matchAll(/gid:\/\/[^/"]+\/ActiveStorage::Blob\/(\d+)/g)].map(([, id]) => Number(id))

/** `inserted` : le nombre de lignes neuves ; `columns` : les colonnes remplies, au moins une fois. */
export type Written = { ids: string[]; inserted: number; columns: string[] }

/** Une copie de la base de référence et de ses fichiers, à soi. Après chaque requête, on lit les tables touchées, puis on les remet. */
export class Copy {
  readonly name: string
  /** Appelé avant chaque remise, tant que les lignes écrites sont là ; rend toutes les tables à remettre (cross-read.ts). */
  beforeRestore: ((tables: readonly string[]) => Promise<readonly string[]>) | null = null
  readonly #client: pg.Client
  #references: References | null = null
  readonly #defaults = new Map<string, string>()

  private constructor(name: string, client: pg.Client) {
    this.name = name
    this.#client = client
  }

  static async create(name: string): Promise<Copy> {
    await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await admin(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`)
    fillFiles(name)
    return new Copy(name, await connect(name))
  }

  /** Les copies d'exécutions tuées avant d'avoir rangé. */
  static async sweep(): Promise<void> {
    const client = await connect("postgres")
    try {
      const { rows } = await client.query<{ name: string }>(
        "SELECT datname AS name FROM pg_database WHERE datname ~ '^lnclass_cmp_p[0-9]+_'",
      )
      for (const { name } of rows)
        if (!isAlive(Number(/_p(\d+)_/.exec(name)?.[1]))) await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    } finally {
      await client.end()
    }
    sweepFiles(isAlive)
  }

  close(): Promise<void> {
    return this.#client.end()
  }

  async query<T extends pg.QueryResultRow>(sql: string): Promise<T[]> {
    return (await this.#client.query<T>(sql)).rows
  }

  async drop(): Promise<void> {
    await this.close()
    await admin(`DROP DATABASE IF EXISTS ${this.name} WITH (FORCE)`)
    dropFiles(this.name)
  }

  /** ActiveStorage::PurgeJob effacera le fichier plus tard ; ici aucune tâche ne tourne, on l'efface donc comme elle le fera. */
  async purge(touched: readonly string[]): Promise<void> {
    if (!touched.includes("solid_queue_jobs")) return
    const rows = await this.query<{ job: string }>(
      `SELECT arguments AS job FROM solid_queue_jobs WHERE class_name = 'ActiveStorage::PurgeJob'
        AND id NOT IN (SELECT id FROM seed.solid_queue_jobs)`,
    )
    const ids = rows.flatMap(({ job }) => purgedBlobs(job)).join(", ")
    if (!ids) return
    // Comme ActiveStorage : un fichier encore attaché reste.
    const free = `(${ids}) AND NOT EXISTS (SELECT 1 FROM active_storage_attachments a WHERE a.blob_id = `
    await this.#client.query(`DELETE FROM active_storage_variant_records v WHERE v.blob_id IN ${free}v.blob_id);
      DELETE FROM active_storage_blobs b WHERE b.id IN ${free}b.id)`)
  }

  async touched(): Promise<string[]> {
    const { rows } = await this.#client.query<{ name: string }>("SELECT DISTINCT name FROM cmp.touched ORDER BY name")
    return rows.map((row) => row.name)
  }

  /** Ce qui a changé dans ces tables depuis l'état de départ. */
  async changes(tables: readonly string[]): Promise<Tables> {
    const references = await this.#readReferences()
    const changed: Record<string, Change> = {}
    for (const table of tables.filter((name) => !TECHNICAL.test(name))) {
      const change = tableChange(
        table,
        await this.#except("seed", "public", table),
        await this.#except("public", "seed", table),
        references,
      )
      if (change.added.length + change.removed.length + change.updated.length > 0) changed[table] = change
    }
    return changed
  }

  /** Les lignes ajoutées ou modifiées dans une table, et les colonnes que ces écritures ont vraiment remplies. */
  async written(table: string): Promise<Written> {
    const defaults = await this.#constantDefaults(table)
    // Une colonne laissée vide ou à sa valeur par défaut n'est pas écrite ; d'une ligne de la graine, seules comptent celles qui changent.
    const rows = await this.query<{ id: string; inserted: boolean; columns: string[] }>(
      `SELECT line->>'id' AS id, seed IS NULL AS inserted, ARRAY(
         SELECT key FROM jsonb_each(line) WHERE value <> 'null'
            AND value IS DISTINCT FROM CASE WHEN seed IS NULL THEN defaults->key ELSE seed->key END) AS columns
         FROM (SELECT to_jsonb(a) AS line, (SELECT to_jsonb(b) FROM seed."${table}" b WHERE b.id = a.id) AS seed FROM public."${table}" a) both_sides,
              (SELECT to_jsonb(d) AS defaults FROM (SELECT ${defaults}) d) d
        WHERE line IS DISTINCT FROM seed`,
    )
    return {
      ids: rows.map(({ id }) => id),
      inserted: rows.filter((row) => row.inserted).length,
      columns: [...new Set(rows.flatMap(({ columns }) => columns))],
    }
  }

  /** Toutes les colonnes de ces tables : « table.colonne ». */
  async columns(tables: readonly string[]): Promise<string[]> {
    const rows = await this.query<{ name: string }>(
      `SELECT table_name || '.' || column_name AS name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN ('${tables.join("', '")}') ORDER BY table_name, ordinal_position`,
    )
    return rows.map(({ name }) => name)
  }

  /** Les valeurs par défaut constantes d'une table, en SQL ; une séquence ou l'heure n'en est pas une. */
  async #constantDefaults(table: string): Promise<string> {
    const known = this.#defaults.get(table)
    if (known) return known
    const rows = await this.query<{ name: string; value: string }>(
      `SELECT column_name AS name, column_default AS value FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = '${table}' AND column_default IS NOT NULL
          AND column_default !~* 'nextval|now\\(|current_|gen_random'`,
    )
    const defaults = rows.map(({ name, value }) => `${value} AS "${name}"`).join(", ") || "NULL AS nothing"
    this.#defaults.set(table, defaults)
    return defaults
  }

  /** Sort de la file de Node (pg-boss) les tâches posées, dans l'ordre. */
  async takeQueuedJobs(): Promise<{ job: string; payload: object }[]> {
    const rows = await this.query<{ job: string; payload: object | null; created_on: string }>(
      `DELETE FROM lnclass_js_jobs.job WHERE state = 'created' AND name NOT LIKE '\\_\\_pgboss%' RETURNING name AS job, data AS payload, created_on`,
    )
    return rows
      .sort((a, b) => Number(new Date(a.created_on)) - Number(new Date(b.created_on)))
      .map(({ job, payload }) => ({ job, payload: payload ?? {} }))
  }

  /** Les tâches de fond posées, pour information : chaque application a ses noms. */
  async jobs(touched: readonly string[]): Promise<string[]> {
    if (!touched.includes("solid_queue_jobs")) return []
    const rows = await this.query<{ name: string }>(
      "SELECT class_name AS name FROM solid_queue_jobs EXCEPT ALL SELECT class_name FROM seed.solid_queue_jobs ORDER BY 1",
    )
    return rows.map((row) => row.name)
  }

  /** Remet les tables touchées, les fichiers effacés et toutes les séquences : la requête suivante part du même état, avec les mêmes identifiants. */
  async restore(touched: readonly string[]): Promise<void> {
    const tables = (await this.beforeRestore?.(touched)) ?? touched
    if (tables.length === 0) return
    const statements = tables.map((table) => `DELETE FROM public."${table}"; INSERT INTO public."${table}" SELECT * FROM seed."${table}"`)
    // replica : ni clé étrangère ni déclencheur pendant la remise. Une table écrite depuis la lecture de `touched` garde sa marque.
    await this.#client.query(
      `BEGIN; SET LOCAL session_replication_role = replica; ${statements.join("; ")};
       DELETE FROM cmp.touched WHERE name IN ('${tables.join("', '")}'); COMMIT`,
    )
    await this.#client.query("SELECT setval(format('public.%I', name)::regclass, greatest(value, 1), value > 0) FROM cmp.sequences")
    if (tables.includes("active_storage_blobs")) fillFiles(this.name)
  }

  async #except(from: string, to: string, table: string): Promise<Row[]> {
    const sql = `SELECT to_jsonb(a)::text AS row FROM ${from}."${table}" a EXCEPT ALL SELECT to_jsonb(b)::text FROM ${to}."${table}" b`
    const { rows } = await this.#client.query<{ row: string }>(sql)
    return rows.map(({ row }) => JSON.parse(row) as Row)
  }

  async #readReferences(): Promise<References> {
    if (this.#references) return this.#references
    const keys = await this.#client.query<{ key: string; target: string }>(
      `SELECT c.conrelid::regclass || '.' || a.attname AS key, c.confrelid::regclass::text AS target
         FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] WHERE c.contype = 'f'`,
    )
    const last = await this.#client.query<{ name: string; value: string }>(
      "SELECT regexp_replace(name, '_id_seq$', '') AS name, value FROM cmp.sequences",
    )
    this.#references = {
      target: new Map(keys.rows.map((row) => [row.key, row.target])),
      last: new Map(last.rows.map((row) => [row.name, Number(row.value)])),
    }
    return this.#references
  }
}
