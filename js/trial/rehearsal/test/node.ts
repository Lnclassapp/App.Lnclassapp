import pg from "pg"
import { site } from "./site.ts"

// Lancé par NodeApp à la place de l'application : les variables PG* disent la base.
if (process.env.JOB_CONCURRENCY === "1") {
  const client = new pg.Client()
  await client.connect()
  await client.query("create schema lnclass_js_jobs")
  await client.query("create table lnclass_js_jobs.job (id int)")
  await client.end()
}
const server = site({}, process.env.SECRET_KEY_BASE ?? "").listen(Number(process.env.PORT), "127.0.0.1")
process.on("SIGTERM", () => process.exit(server.listening ? 0 : 1))
