import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

/** Les écritures dont le nom de table est une variable : ce que ces variables peuvent valoir. Une nouvelle s'ajoute ici. */
const BY_VARIABLE: Readonly<Record<string, readonly string[]>> = {
  "catalog/repositories/referential-completer.ts table": ["levels", "series", "materials"],
  "catalog/repositories/rows.ts table": ["courses", "essentials"],
  "catalog/repositories/content-tree-writer.ts table": [
    "courses",
    "essentials",
    "subjects",
    "exercises",
    "questions",
    "answers",
    "action_text_rich_texts",
  ],
  "shared/file-store.ts TABLES[recordType]": [
    "users",
    "messages",
    "article_images",
    "question_images",
    "import_reports",
    "crm_generations",
  ],
  'classroom/repositories/study-room-pilot-repository.ts scope === "level" ? "levels" : "classrooms"': ["levels", "classrooms"],
}

const COMMENT = /\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g
const KYSELY = /\.(insertInto|updateTable|mergeInto|replaceInto)\(\s*([^)]+?)\s*\)/g
/** « UPDATE » seul suit aussi ON CONFLICT DO et FOR : ce n'est pas une table. */
const SQL =
  /(\bINSERT\s+INTO|\bMERGE\s+INTO|(?<!\bDO\s+)(?<!\bFOR\s+)(?<!\bNO\s+KEY\s+)\bUPDATE)\s+(?:ONLY\s+)?(\$\{sql\.table\([^)]+\)\}|\$\{[^}]+\}|"?[a-z_]+"?)/g

/** Les tables qu'un texte écrit : `named`, dites en toutes lettres ; `variables`, à chercher dans BY_VARIABLE. */
export function writesIn(text: string, { insertsOnly = false } = {}): { named: string[]; variables: string[] } {
  const source = text.replace(COMMENT, "")
  const kept = ([, verb = ""]: RegExpExecArray): boolean => !insertsOnly || !/^update/i.test(verb)
  const kysely = [...source.matchAll(KYSELY)]
    .filter(kept)
    .map(([, , target = ""]) => /^"(\w+)(?: as \w+)?"$/.exec(target)?.[1] ?? { variable: target })
  const raw = [...source.matchAll(SQL)]
    .filter(kept)
    .map(([, , target = ""]) =>
      target.startsWith("$") ? { variable: /^\$\{(?:sql\.table\()?(.+?)\)?\}$/.exec(target)?.[1] ?? target } : target.replaceAll('"', ""),
    )
  const all = [...kysely, ...raw]
  return {
    named: all.filter((target) => typeof target === "string"),
    variables: all.flatMap((target) => (typeof target === "string" ? [] : [target.variable])),
  }
}

/** Toutes les tables que les adaptateurs de l'app insèrent ou modifient (`insertsOnly` : insèrent seulement) ; lève sur une écriture que BY_VARIABLE ne connaît pas. */
export function writtenTables(infrastructure: string, options: { insertsOnly?: boolean } = {}): string[] {
  const tables = new Set<string>()
  for (const file of readdirSync(infrastructure, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"))) {
    const { named, variables } = writesIn(readFileSync(join(infrastructure, file), "utf8"), options)
    for (const name of named) tables.add(name)
    for (const variable of variables) {
      const known = BY_VARIABLE[`${file} ${variable}`]
      if (!known) throw new Error(`${file} écrit dans « ${variable} » : dire quelles tables dans cross-read/written-tables.ts`)
      for (const name of known) tables.add(name)
    }
  }
  return [...tables].sort()
}
