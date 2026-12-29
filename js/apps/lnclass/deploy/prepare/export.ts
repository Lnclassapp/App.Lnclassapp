// L'outil du dépôt, jamais du serveur : tire reference/ d'une copie de la base de référence (js/tools/compare/seed/README.md).
// DATABASE_URL=… node deploy/prepare/export.ts <dossier storage de la référence>, depuis apps/lnclass. Il ne fait que lire la base.
// Il écrit une ligne JSON par ligne de table, sans aucun accès (rules.ts), et chaque fichier joint une seule fois.
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { DRAWN, DRAWN_BY_DATABASE, DRAWN_COLUMNS, includes, isLeftOut, type Row } from "./rules.ts"

const TARGET = join(import.meta.dirname, "reference")
const DRAWN_HERE: readonly string[] = Object.values(DRAWN_COLUMNS).flat()
/** Un titre qui nomme un jour serait faux le lendemain. */
const TEXTS = new Map([["Composition du mercredi", "Composition du jour"]])

const seen = new Set<string>()

const [source] = process.argv.slice(2)
if (!source || !process.env.DATABASE_URL) throw new Error("usage : DATABASE_URL=… node deploy/prepare/export.ts <dossier storage>")

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query("SET default_transaction_read_only = on")

const { rows: columns } = await client.query<{ table: string; column: string; has_default: boolean }>(`
  SELECT c.table_name AS table, c.column_name AS column, c.column_default IS NOT NULL AS has_default
  FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
  WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' ORDER BY c.table_name, c.ordinal_position`)

const lines: string[] = []
for (const [table, fields] of Map.groupBy(columns, ({ table }) => table)) {
  if (isLeftOut(table)) continue
  const { rows } = await client.query<{ row: Row }>(`SELECT to_jsonb(t) AS row FROM public.${pg.escapeIdentifier(table)} t ORDER BY 1`)
  for (const { row } of rows.sort((a, b) => Number(a.row.id) - Number(b.row.id))) {
    const kept: Row = { table }
    for (const { column, has_default } of fields) {
      const value = exported(`${table}.${column}`, row[column])
      // Un vide se passe d'écriture, sauf là où la base mettrait sa valeur par défaut.
      if (value !== undefined && (value !== null || has_default)) kept[column] = value
    }
    lines.push(JSON.stringify(table === "active_storage_blobs" ? withFile(kept, String(row.key)) : kept))
  }
}
await client.end()
writeFileSync(join(TARGET, "data.jsonl"), `${lines.join("\n")}\n`)
console.log(`${lines.length} lignes écrites dans ${TARGET}`)

function exported(column: string, value: unknown): unknown {
  if (includes(DRAWN_BY_DATABASE, column)) return undefined
  if (includes(DRAWN_HERE, column)) return value === null ? null : DRAWN
  if (column === "audit_events.ip_address") return null
  return typeof value === "string" ? withoutSignature(TEXTS.get(value) ?? value) : value
}

/** Un identifiant signé porte la signature de la clé de test : seule sa cible est gardée. */
function withoutSignature(text: string): string {
  return text.replace(/sgid="([^"]+)--[0-9a-f]+"/g, (_, claims: string) => {
    const envelope = Buffer.from(claims, "base64url").toString("utf8")
    const [, model, id] = envelope.match(/"gid:\/\/[\w-]+\/([\w:]+)\/(\d+)/) ?? []
    if (!model || !id) throw new Error("image citée illisible dans un texte riche")
    return `sgid="{{image:${model}:${id}}}"`
  })
}

/** Le fichier d'une pièce jointe, nommé par son contenu : deux pièces identiques n'en gardent qu'un. key dit lequel. */
function withFile(row: Row, key: string): Row {
  const sum = createHash("sha256").update(String(row.checksum)).digest("hex").slice(0, 8)
  const extension = String(row.filename).split(".").at(-1)
  // Un import est rangé octet pour octet : en .txt, le contrôle de style du dépôt ne le reformate pas.
  const name = `${sum}.${extension === "json" ? "json.txt" : extension}`
  if (!seen.has(name)) writeFileSync(join(TARGET, "files", name), readFileSync(join(source ?? "", key.slice(0, 2), key.slice(2, 4), key)))
  seen.add(name)
  return { ...row, key: name }
}
