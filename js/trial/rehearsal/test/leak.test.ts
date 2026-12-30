import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync } from "node:fs"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { text } from "node:stream/consumers"
import { afterAll, beforeAll, expect, test } from "vitest"
import {
  addCard,
  addSession,
  addTotp,
  addUser,
  createDatabase,
  type Database,
  encryption,
  planted,
  rails,
} from "../../dry-run/test/support.ts"
import { STEPS } from "../src/lines.ts"
import { nodeFolder, site } from "./site.ts"

/** Le journal est public : tout ce qui est planté ici est reconnaissable, et rien ne doit ressortir du vrai programme. */
const SECRET_KEY_BASE = "cle-factice-de-cookies-".repeat(4)
const FORM = /^repetition [a-z-]+ (OK|ECHEC( cause=[a-z]+)?)( [a-z_]+=(\d+(\.\d)?|<5|\?))*$/
const scratch = mkdtempSync(join(tmpdir(), "repetition-Zzfuite-"))
let database: Database
let verdict: Database
let server: ReturnType<typeof site>
let env: Record<string, string>

beforeAll(async () => {
  database = await createDatabase("repet_fuite")
  verdict = await createDatabase("repet_verdict")
  for (const role of ["student", "student", "teacher", "school_admin", "team"])
    await addSession(database, await addUser(database, { role }))
  for (let i = 0; i < 3; i++) await addCard(database, rails.active_record.card.stored)
  await addTotp(database, rails.active_record.totp.stored)
  await database.query("update totp_credentials set user_id = (select id from users where role = 'team'), confirmed_at = now()")
  await verdict.query("create table restauration (cause text, age_minutes int, taille_mo int, secondes int)")
  await verdict.query("insert into restauration values (null, 600, 40, 12)")

  const url = new URL(database.url)
  const settings = {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: url.username,
    password: url.password,
    database: database.name,
  }
  server = site(settings, SECRET_KEY_BASE).listen(0, "127.0.0.1")
  await once(server, "listening")
  nodeFolder(scratch)
  const { primary_key, deterministic_key, key_derivation_salt } = rails.encryption
  env = {
    PATH: process.env.PATH ?? "",
    PGHOST: settings.host,
    PGPORT: String(settings.port),
    PGUSER: settings.user,
    PGPASSWORD: settings.password,
    PGDATABASE: settings.database,
    VERDICT_DATABASE: verdict.name,
    RAILS_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    APP_HOSTS: "repetition.test",
    APP_DIRECTORY: scratch,
    NODE_PORT: process.env.REHEARSAL_PORT ?? "4690",
    SECRET_KEY_BASE,
    ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: primary_key,
    ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: deterministic_key,
    ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: key_derivation_salt,
  }
})
afterAll(async () => {
  server.close()
  await database.drop()
  await verdict.drop()
})

const run = async (program: string, changes: Record<string, string> = {}) => {
  const child = spawn(process.execPath, [new URL(program, import.meta.url).pathname], { env: { ...env, ...changes }, stdio: "pipe" })
  const [stdout, stderr, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, "close")])
  const known = [
    ...planted,
    rails.active_record.card.clear,
    rails.active_record.totp.clear,
    SECRET_KEY_BASE,
    encryption,
    "Zzfuite",
    "FICTIF",
  ]
  expect(known.filter((word) => `${stdout}${stderr}`.includes(word))).toEqual([])
  expect(stderr).toBe("")
  const lines = stdout.trimEnd().split("\n")
  expect(lines.filter((line) => !FORM.test(line))).toEqual([])
  return { code, lines }
}
const failed = (lines: string[]) => lines.filter((line) => line.includes("ECHEC")).map((line) => line.split(" ").slice(1, 4).join(" "))

test("toute la répétition réussit, et rien de la base ne sort", { timeout: 90_000 }, async () => {
  const { code, lines } = await run("closed.ts")
  expect(failed(lines)).toEqual([])
  expect(lines.map((line) => line.split(" ")[1]).sort()).toEqual([...STEPS].sort())
  expect(code).toBe(0)
})

test("de mauvaises clés se voient, sans être citées", { timeout: 90_000 }, async () => {
  await database.query("drop schema if exists lnclass_js_jobs cascade")
  const { code, lines } = await run("closed.ts", { ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: "Zzfuite", SECRET_KEY_BASE: "Zzfuite-".repeat(8) })
  expect(failed(lines)).toEqual(expect.arrayContaining(["seconds-facteurs ECHEC cause=cle", "pages-rails ECHEC cause=session"]))
  expect(code).toBe(1)
})

test("une requête refusée cite une donnée : seul son genre est dit", { timeout: 90_000 }, async () => {
  await database.query("drop schema if exists lnclass_js_jobs cascade")
  await database.query("alter table sessions add constraint refus check (user_id is null) not valid")
  const { lines } = await run("closed.ts")
  await database.query("alter table sessions drop constraint refus")
  expect(failed(lines)).toContain("pages-rails ECHEC cause=sql")
})

test("la base qui n'est pas une copie est refusée", async () => {
  const { code, lines } = await run("closed.ts", { PGDATABASE: "postgres" })
  expect(failed(lines)).toEqual(["lignes-avant ECHEC cause=ecart", "fin ECHEC etapes=3"])
  expect(code).toBe(1)
})

test("un arrêt brutal ne dit rien de plus", async () => {
  const { code, lines } = await run("../src/main.ts", { TMPDIR: "/Zzfuite" })
  expect(lines).toEqual(["repetition fin ECHEC cause=autre"])
  expect(code).toBe(1)
})
