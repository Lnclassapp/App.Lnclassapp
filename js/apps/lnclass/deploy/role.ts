import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"

/** Le service « node-role » de la production : joue role.sql, puis donne au rôle un mot de passe que personne ne connaît. */
const { PGHOST = "db", PGUSER = "lnclass", PGDATABASE = "lnclass_production" } = process.env
const { DB_PASSWORD_FILE = "/secrets/db_password", ROLE_PASSWORD_FILE = "/node-secrets/password" } = process.env

if (!existsSync(ROLE_PASSWORD_FILE)) {
  // Laissé par un arrêt au milieu, il est en lecture seule : l'écriture serait refusée à chaque démarrage.
  rmSync(`${ROLE_PASSWORD_FILE}.partiel`, { force: true })
  writeFileSync(`${ROLE_PASSWORD_FILE}.partiel`, randomBytes(32).toString("hex"), { mode: 0o400 })
  renameSync(`${ROLE_PASSWORD_FILE}.partiel`, ROLE_PASSWORD_FILE)
}
const client = new pg.Client({
  host: PGHOST,
  user: PGUSER,
  database: PGDATABASE,
  password: readFileSync(DB_PASSWORD_FILE, "utf8").trim(),
})
await client.connect()
try {
  await client.query(readFileSync(join(import.meta.dirname, "role.sql"), "utf8"))
  await client.query(`ALTER ROLE lnclass_js PASSWORD ${client.escapeLiteral(readFileSync(ROLE_PASSWORD_FILE, "utf8"))}`)
} finally {
  await client.end()
}
console.log("rôle lnclass_js prêt")
