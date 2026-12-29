// Des bases vides pour les tests de la préparation, sur le PostgreSQL local, chacune effacée à la fin.
// Les clés sont tirées ici : la préparation ne doit rien devoir aux clés de test de l'application.
import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pg from "pg"
import { config, configure } from "#server/config.ts"

const SERVER = process.env.TEST_DATABASE_SERVER ?? "postgresql://trial:trial@127.0.0.1:5432"

export async function query<T extends pg.QueryResultRow>(url: string, text: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return (await client.query<T>(text, values)).rows
  } finally {
    await client.end()
  }
}

export async function emptyDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `essai_ligne_${randomBytes(6).toString("hex")}`
  await query(`${SERVER}/postgres`, `CREATE DATABASE ${name} TEMPLATE template0`)
  return { url: `${SERVER}/${name}`, drop: () => drop(name) }
}

/** Un nettoyage automatique de PostgreSQL peut occuper la base un instant : on réessaie. */
async function drop(name: string, attempts = 20): Promise<void> {
  try {
    await query(`${SERVER}/postgres`, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
  } catch (error) {
    if (attempts <= 1 || !/permission denied to terminate process|being accessed/.test(String(error))) throw error
    await new Promise((resolve) => setTimeout(resolve, 250))
    await drop(name, attempts - 1)
  }
}

const key = (): string => randomBytes(32).toString("hex")

/** Les clés et le rangement d'un serveur neuf ; la fonction rendue efface le dossier. */
export function freshServer(): () => void {
  const root = mkdtempSync(join(tmpdir(), "preparation-"))
  configure({
    ...config(),
    secretKeyBase: key(),
    encryption: { primaryKey: key(), deterministicKey: key(), keyDerivationSalt: key() },
    storage: { service: "local", root, bucket: null },
  })
  return () => {
    configure(null)
    rmSync(root, { recursive: true, force: true })
  }
}

/** Toutes les tables, vues et compteurs qui ne sont pas à PostgreSQL. */
export const relations = async (url: string): Promise<number> =>
  (
    await query(
      url,
      `SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relkind IN ('r', 'S', 'v') AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'`,
    )
  ).length

/** Chaque ligne de chaque table, en texte : « table: (…) ». */
export async function everyRow(url: string): Promise<string[]> {
  const tables = await query<{ name: string }>(url, "SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'")
  const union = tables.map(({ name }) => `SELECT '${name}: ' || t::text AS line FROM public.${name} t`).join(" UNION ALL ")
  return (await query<{ line: string }>(url, `${union} ORDER BY 1`)).map(({ line }) => line)
}
