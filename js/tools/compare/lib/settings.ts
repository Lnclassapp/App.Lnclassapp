import { readFileSync } from "node:fs"
import { join } from "node:path"

export const HERE = join(import.meta.dirname, "..")
export const REPO = join(HERE, "../../..")
const SCRATCH = process.env.LNCLASS_SCRATCH ?? "/tmp/claude-0/s/990960632633/scratchpad"

/** Dossier de référence : Rails, graine (pg_dump), fichiers, résultats. Hors du dépôt. */
export const REFERENCE = process.env.LNCLASS_REF ?? join(SCRATCH, "ref")
export const TEMPLATE = "lnclass_ref"
export const databaseUrl = (name: string): string => `postgres://dev-rails:dev-rails@127.0.0.1:5432/${name}`

/** settings.env : l'instant figé, les clés fictives et les drapeaux, les mêmes pour Rails et pour Node. */
export const SETTINGS: Readonly<Record<string, string>> = Object.fromEntries(
  readFileSync(join(HERE, "settings.env"), "utf8")
    .split("\n")
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
)

export const setting = (name: string): string => {
  const value = SETTINGS[name]
  if (value === undefined) throw new Error(`settings.env : ${name} manque`)
  return value
}
