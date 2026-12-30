import { readFileSync } from "node:fs"

const SCHEMA = readFileSync(new URL("../../../../db/schema.rb", import.meta.url), "utf8")
const TYPES: Record<string, string> = {
  bigint: "bigint",
  bigserial: "bigserial",
  boolean: "boolean",
  date: "date",
  datetime: "timestamp(6)",
  integer: "integer",
  jsonb: "jsonb",
  string: "varchar",
  text: "text",
  uuid: "uuid",
}

/** Les vraies tables, lues dans db/schema.rb : une colonne renommée dans Rails fait échouer ces tests. Sans index ni clé étrangère. */
export const createTables = (names: readonly string[]): string => names.map(createTable).join(";\n")

const createTable = (name: string): string => {
  const body = new RegExp(`create_table "${name}", force: :cascade do \\|t\\|\\n(.*?)\\n  end`, "s").exec(SCHEMA)?.[1]
  if (!body) throw new Error(`table ${name} absente de db/schema.rb`)
  const lines = body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => !line.startsWith("t.index"))
  return `create table ${name} (id bigserial primary key, ${lines.map(definition).join(", ")})`
}

const definition = (line: string): string => {
  const check = /^t\.check_constraint "((?:[^"\\]|\\.)*)"/.exec(line)?.[1]
  if (check) return `check (${check.replaceAll("\\\\", "\\")})`
  const [, type = "", column] = /^t\.(\w+) "(\w+)"/.exec(line) ?? []
  const sql = TYPES[type]
  if (!sql) throw new Error(`ligne de schéma inconnue : ${line}`)
  const limit = /limit: (\d+)/.exec(line)?.[1]
  const value = /default: ("[^"]*"|\d+|true|false|\[\]|\{\})/.exec(line)?.[1]
  const array = line.includes("array: true")
  const standard = value && ` default '${value === "[]" ? (array ? "{}" : "[]") : value.replaceAll('"', "")}'`
  return `${column} ${sql}${limit ? `(${limit})` : ""}${array ? "[]" : ""}${line.includes("null: false") ? " not null" : ""}${standard ?? ""}`
}
