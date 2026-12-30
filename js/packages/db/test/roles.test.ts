import { type ChildProcess, execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pg from "pg"
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest"

const SCHEMA = readFileSync(join(import.meta.dirname, "../src/generated/schema.sql"), "utf8")
const ROLE = readFileSync(join(import.meta.dirname, "../../../apps/lnclass/deploy/role.sql"), "utf8")

// Un rôle vaut pour tout un serveur, et role.sql veut un superutilisateur : ce test démarre son propre serveur,
// jetable, joint par un fichier et sans port ; le serveur partagé n'en voit rien.
let folder = ""
let server: ChildProcess | undefined
let owner: pg.Client
let application: pg.Client

function binaries(): string {
  const root = "/usr/lib/postgresql"
  const versions = existsSync(root) ? readdirSync(root).sort((a, b) => Number(b) - Number(a)) : []
  const found = versions.map((version) => join(root, version, "bin")).find((path) => existsSync(join(path, "initdb")))
  if (!found) throw new Error(`Serveur PostgreSQL introuvable sous ${root} : initdb et postgres sont nécessaires à ce test.`)
  return found
}

/** PostgreSQL refuse de tourner en root : on emprunte alors le compte postgres de la machine. */
function identity(): { uid?: number; gid?: number } {
  if (process.getuid?.() !== 0) return {}
  const [uid, gid] = ["-u", "-g"].map((flag) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" })))
  return { uid: uid as number, gid: gid as number }
}

async function connect(user: string, attempts = 100): Promise<pg.Client> {
  const client = new pg.Client({ host: folder, user, database: "postgres" })
  try {
    await client.connect()
    return client
  } catch (error) {
    if (attempts <= 1 || server?.exitCode !== null) throw error
    await new Promise((resolve) => setTimeout(resolve, 100))
    return connect(user, attempts - 1)
  }
}

beforeAll(async () => {
  const bin = binaries()
  const as = identity()
  folder = mkdtempSync(join(tmpdir(), "lnclass-roles-"))
  if (as.uid !== undefined && as.gid !== undefined) chownSync(folder, as.uid, as.gid)
  const data = join(folder, "data")
  const options = { ...as, cwd: folder, stdio: "ignore" as const }
  execFileSync(join(bin, "initdb"), ["-D", data, "-U", "rails", "-A", "trust", "-E", "UTF8", "--locale=C", "--no-sync"], options)
  server = spawn(join(bin, "postgres"), ["-D", data, "-k", folder, "-c", "listen_addresses=", "-c", "fsync=off"], options)

  owner = await connect("rails")
  await owner.query(SCHEMA)
  // Le déploiement rejoue le fichier à chaque démarrage.
  for (let time = 0; time < 2; time++) await owner.query(ROLE)
  await owner.query("SET search_path = public; CREATE TABLE added_later (id serial PRIMARY KEY)")
  application = await connect("lnclass_js")
}, 60_000)

afterAll(async () => {
  await application?.end()
  await owner?.end()
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit")
    server.kill("SIGINT")
    await stopped
  }
  if (folder) rmSync(folder, { recursive: true, force: true })
}, 30_000)

beforeEach(async () => {
  await application.query("BEGIN")
  return async () => {
    await application.query("ROLLBACK")
  }
})

test("l'application lit et écrit une table créée après elle par Rails", async () => {
  await application.query("INSERT INTO added_later DEFAULT VALUES")
  await application.query("UPDATE added_later SET id = 7")
  expect((await application.query("SELECT id FROM added_later")).rows).toEqual([{ id: 7 }])
  expect((await application.query("DELETE FROM added_later")).rowCount).toBe(1)
})

test("l'application a les quatre droits d'écriture et de lecture sur toutes les tables, et ses séquences", async () => {
  const { rows } = await owner.query<{ name: string; open: boolean }>(`
    SELECT relname AS name, CASE relkind
      WHEN 'S' THEN has_sequence_privilege('lnclass_js', oid, 'USAGE') AND has_sequence_privilege('lnclass_js', oid, 'SELECT')
      ELSE (SELECT bool_and(has_table_privilege('lnclass_js', c.oid, p)) FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p)
      END AS open
    FROM pg_class c WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'S')`)
  const names = rows.map(({ name }) => name)
  for (const name of ["users", "users_id_seq", "added_later", "added_later_id_seq"]) expect(names).toContain(name)
  expect(rows.filter(({ open }) => !open)).toEqual([])
})

test("l'application n'a aucun autre droit, sur aucune table", async () => {
  const { rows } = await owner.query(`SELECT relname, p FROM pg_class c, unnest(ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND has_table_privilege('lnclass_js', c.oid, p)`)
  expect(rows).toEqual([])
})

test.each([
  "CREATE TABLE public.intruse (id int)",
  "ALTER TABLE users ADD COLUMN intruse int",
  "DROP TABLE added_later",
  "TRUNCATE added_later",
  "CREATE SCHEMA intrus",
  "CREATE ROLE intrus",
])("l'application se voit refuser %s", async (statement) => {
  // 42501 : droit insuffisant. Une faute dans l'ordre donnerait un autre code.
  await expect(application.query(statement)).rejects.toMatchObject({ code: "42501" })
})

test("l'application ne crée de tables que dans le schéma de ses tâches", async () => {
  await application.query("CREATE TABLE lnclass_js_jobs.sienne (id int)")
  const { rows } = await application.query(`SELECT nspname FROM pg_namespace
    WHERE nspname !~ '^pg_' AND has_schema_privilege(oid, 'CREATE')`)
  expect(rows).toEqual([{ nspname: "lnclass_js_jobs" }])
})

test("l'application se connecte, sans aucun droit sur le serveur", async () => {
  const { rows } = await application.query(`SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    FROM pg_roles WHERE rolname = current_user`)
  expect(rows).toEqual([
    { rolcanlogin: true, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false },
  ])
})
