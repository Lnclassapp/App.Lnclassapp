// Chargé dans l'app Node par cross-read.ts seul (LNCLASS_INSTANTS, lib/apps.ts) : note chaque instant qu'elle envoie à PostgreSQL,
// avant toute conversion du pilote. Rails doit relire l'un d'eux, à la microseconde près (rails/cross_read.rb).
import { appendFileSync } from "node:fs"
import pg from "pg"
import { instantsIn, noted } from "./instants.ts"

const file = process.env.LNCLASS_INSTANTS
if (!file) throw new Error("LNCLASS_INSTANTS manque")

type Query = (...args: unknown[]) => unknown
const client = pg.Client.prototype as unknown as { query: Query }
const query = client.query
client.query = function (this: unknown, ...args) {
  const [statement, values] = args
  const sent = statement as string | { text?: string; values?: unknown } | null
  const instants = instantsIn(Array.isArray(values) ? values : typeof sent === "string" ? undefined : sent?.values)
  const text = typeof sent === "string" ? sent : (sent?.text ?? "")
  if (instants.length > 0) appendFileSync(file, `${noted(text, instants).join("\n")}\n`)
  return query.apply(this, args)
}
