// Écrit src/generated/{schema.sql,schema.ts,metadata.json} depuis une base chargée par Rails (db:schema:load).
// Usage : DATABASE_URL=postgres://… pnpm --filter @lnclass/db generate
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"

type Row = {
  table: string
  column: string
  udt: string
  nullable: boolean
  default: string | null
  parent: string | null
  length: number | null
  check: string | null
}

const url = process.env.DATABASE_URL
if (!url) throw new Error("DATABASE_URL manque")
const target = join(import.meta.dirname, "../src/generated")
mkdirSync(target, { recursive: true })

const IGNORED = ["ar_internal_metadata", "schema_migrations"]
const SCALARS: Record<string, string> = {
  bool: "boolean",
  bytea: "Buffer",
  date: "string",
  int2: "number",
  int4: "number",
  int8: "number",
  jsonb: "unknown",
  numeric: "number",
  text: "string",
  timestamp: "Timestamp",
  uuid: "string",
  varchar: "string",
}

const client = new pg.Client({ connectionString: url })
await client.connect()
const { rows } = await client.query<Row>(
  `
  SELECT c.relname AS "table", a.attname AS "column", t.typname AS udt, NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS "default",
         (SELECT f.confrelid::regclass::text FROM pg_constraint f WHERE f.contype = 'f' AND f.conrelid = c.oid AND f.conkey = ARRAY[a.attnum] LIMIT 1) AS parent,
         CASE WHEN t.typname = 'varchar' AND a.atttypmod > 0 THEN a.atttypmod - 4 END AS length,
         (SELECT string_agg(pg_get_constraintdef(k.oid), ' ') FROM pg_constraint k
          WHERE k.contype = 'c' AND k.conrelid = c.oid AND k.conkey = ARRAY[a.attnum]) AS "check"
  FROM pg_class c
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  JOIN pg_type t ON t.oid = a.atttypid
  LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
  WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.relname <> ALL ($1)
  ORDER BY c.relname, a.attnum`,
  [IGNORED],
)
await client.end()

const tables = Map.groupBy(rows, (row) => row.table)
const pascal = (name: string) => name.replace(/(^|_)([a-z0-9])/g, (_, __, letter: string) => letter.toUpperCase())

function typeOf({ udt, nullable, ...row }: Row): string {
  const scalar = udt.startsWith("_") ? `${SCALARS[udt.slice(1)]}[]` : SCALARS[udt]
  if (!scalar || scalar.startsWith("undefined")) throw new Error(`type inconnu : ${row.table}.${row.column} ${udt}`)
  const full = nullable && scalar !== "unknown" ? `${scalar} | null` : scalar
  return row.default ? `Generated<${full}>` : full
}

const interfaces = [...tables].map(
  ([table, columns]) =>
    `export interface ${pascal(table)}Table {\n${columns.map((row) => `  ${row.column}: ${typeOf(row)}`).join("\n")}\n}`,
)
writeFileSync(
  join(target, "schema.ts"),
  `// Généré par scripts/generate.ts depuis la base de Rails. Ne pas éditer.
import type { ColumnType } from "kysely"

export type Timestamp = ColumnType<Date, Date | string, Date | string>
/** Facultative à l'écriture : la base a une valeur par défaut. Une colonne « unknown » est du jsonb, écrite avec jsonb(). */
export type Generated<T> = T extends ColumnType<infer S, infer I, infer U> ? ColumnType<S, I | undefined, U> : ColumnType<T, T | undefined, T>

${interfaces.join("\n\n")}

export interface DB {
${[...tables.keys()].map((table) => `  ${table}: ${pascal(table)}Table`).join("\n")}
}
`,
)
// La première valeur d'une contrainte « colonne IN (…) » : les fabriques de test s'en servent.
const firstAllowed = (check: string | null): string | null => check?.match(/= ANY \(\(?ARRAY\[\(?'([^']*)'/)?.[1] ?? null
const metadata = Object.fromEntries(
  [...tables].map(([table, columns]) => [
    table,
    columns.map(({ column, udt, nullable, parent, length, ...row }) => ({
      column,
      udt,
      required: !nullable && row.default === null,
      parent,
      length,
      first: firstAllowed(row.check),
    })),
  ]),
)
writeFileSync(join(target, "metadata.json"), `${JSON.stringify(metadata)}\n`)

const dump = execFileSync("pg_dump", ["--schema-only", "--no-owner", "--no-privileges", "--schema=public", url], {
  encoding: "utf8",
  maxBuffer: 2 ** 26,
})
const kept = dump
  .split("\n")
  .filter((line) => !/^(--|SET |SELECT pg_catalog|\\|CREATE SCHEMA|COMMENT ON SCHEMA)/.test(line))
  .join("\n")
  .replace(/\n{2,}/g, "\n")
  .trim()
writeFileSync(
  join(target, "schema.sql"),
  `-- Généré par scripts/generate.ts. Ne pas éditer.\nCREATE EXTENSION IF NOT EXISTS pg_trgm;\n${kept}\n`,
)
console.log(`${tables.size} tables`)
