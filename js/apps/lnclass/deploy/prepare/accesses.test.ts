// Une seule base préparée : rien de public n'y survit, les codes affichés ouvrent l'application, les dates suivent le jour.
import { createHash, createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { closeDatabase, configureDatabase } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { afterAll, beforeAll, expect, it } from "vitest"
import { config, secretDigestKey } from "#server/config.ts"
import { pinMatches } from "#server/infrastructure/identity/repositories/pin-digest.ts"
import { totpCode, totpStep } from "#server/infrastructure/identity/repositories/totp.ts"
import { type Client, testApp, visitor } from "../../test/support/index.ts"
import { type Access, OPENED } from "./accesses.ts"
import { prepare } from "./prepare.ts"
import { readTables, transform } from "./reference.ts"
import { emptyDatabase, everyRow, freshServer, query } from "./support.ts"

let url = ""
let accesses: Access[] = []
const cleanups: (() => Promise<void> | void)[] = []

beforeAll(async () => {
  cleanups.push(freshServer())
  const database = await emptyDatabase()
  cleanups.push(database.drop)
  url = database.url
  const done = await prepare(url)
  if (done.status !== "prepared") throw new Error("base non préparée")
  accesses = done.accesses
  configureDatabase(url, { max: 5 })
  cleanups.push(closeDatabase)
  await testApp()
})
afterAll(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, index) => `0${from + index}`)
const md5 = (text: string): string => createHash("md5").update(text).digest("hex")
const ids = Array.from({ length: 60 }, (_, index) => index + 1)

/** Ce que js/tools/compare/seed/README.md et ses recettes publient : contacts, codes, jetons, liens. */
const TOKENS = [
  "invitation-equipe-0000000000000001",
  "invitation-direction-00000000001",
  "invitation-revoquee-000000000001",
  "invitation-expiree-0000000000001",
  "e1e1000000000001",
  "e1e1000000000002",
  "acacacacacacacac00000000000000000000000000000001",
  "acacacacacacacac00000000000000000000000000000002",
  "ref-appareil",
  "ref-session-admin_sans_code_saisi",
  "ref-session-awa",
  "JBSWY3DPEHPK3PXP",
  "abcd-efgh",
  "24682468",
]
const PUBLISHED = [
  ...range(100000001, 100000140),
  ...range(500000001, 500000007),
  ...range(700000001, 700000060),
  ...["awatraar", "pamers", "fammby", "sagune", "vepxrt", "push.invalid", "ref-session", "{{"],
  ...["CARTEXNEUVE2", "CARTEXNEUVE3", "CARTEXNEUVE4", "CARTEXPRSE22", "CARTEXANNU22"],
  ...TOKENS,
  ...ids.map((id) => md5(`classe.${id}`).slice(0, 6).replaceAll("0", "y").replaceAll("1", "z")),
  ...[
    "classrooms.link_token",
    "schools.direction_invite_token",
    "schools.team_invite_token",
    "teacher_schools.invite_token",
    "teacher_profiles.referral_token",
  ].flatMap((column) => ids.map((id) => md5(`${column}.${id}`).slice(0, 12))),
]

it("aucun contact, code, jeton ni secret publié ne survit, ni en clair ni sous une empreinte", async () => {
  const text = (await everyRow(url)).join("\n")
  expect(PUBLISHED.filter((secret) => text.includes(secret))).toEqual([])
  const digests = TOKENS.flatMap((token) => [
    createHash("sha256").update(token).digest("hex"),
    createHmac("sha256", secretDigestKey()).update(token).digest("hex"),
  ])
  expect(digests.filter((digest) => text.includes(digest))).toEqual([])
})

it("aucun identifiant public ni de visiteur de la référence ne survit, même dans un texte", async () => {
  const text = (await everyRow(url)).join("\n")
  const known = readTables().flatMap(({ rows }) =>
    rows.flatMap((row) =>
      Object.entries(row).flatMap(([column, value]) => (/(public|visitor)_id$/.test(column) && value ? [String(value)] : [])),
    ),
  )
  expect(known.length).toBeGreaterThan(200)
  expect(known.filter((id) => text.includes(id))).toEqual([])
})

it("aucun compte ne garde le code commun ; les comptes non affichés n'ont pas de code à quatre chiffres", async () => {
  const digests = await query<{ pin_digest: string; accounts: number }>(
    url,
    "SELECT pin_digest, count(*)::int AS accounts FROM users GROUP BY 1",
  )
  for (const { pin_digest } of digests) expect(await pinMatches("2468", pin_digest)).toBe(false)
  expect(digests.filter(({ accounts }) => accounts > 1)).toHaveLength(1)
  expect(digests).toHaveLength(OPENED.length + 1)
})

it("ni session, ni appareil connu, ni double facteur, ni abonnement repris", async () => {
  for (const table of [
    "sessions",
    "known_device_accounts",
    "totp_credentials",
    "backup_codes",
    "pin_recovery_codes",
    "push_subscriptions",
    "login_attempts",
  ])
    expect([table, await query(url, `SELECT * FROM ${table}`)]).toEqual([table, []])
})

it("les cartes sont chiffrées avec les clés de ce serveur, avec des codes neufs", async () => {
  const cards = await query<{ code: string }>(url, "SELECT code FROM billing_activation_cards")
  const { deterministic } = activeRecordEncryption(config().encryption)
  const codes = cards.map(({ code }) => deterministic.decrypt(code))
  expect(new Set(codes).size).toBe(5)
  for (const code of codes) expect(code).toMatch(/^[A-Z0-9]{12}$/)
})

const signIn = async (access: Access): Promise<{ client: Client; redirect: string }> => {
  const client = visitor()
  // Chacun son adresse : la limite de connexions par minute reste active.
  const headers = { "X-Forwarded-For": `10.0.0.${accesses.indexOf(access) + 1}` }
  const reply = await client.post<{ redirect: string }>("/api/session", { contact: access.contact, pin: access.pin }, { headers })
  return { client, redirect: reply.json.redirect }
}
const access = (role: string): Access => {
  const found = accesses.find((entry) => entry.role.startsWith(role))
  if (!found) throw new Error(`${role} : aucun accès`)
  return found
}

it("chaque code affiché ouvre l'accueil de son rôle ; l'ancien code commun, aucun", async () => {
  expect(accesses).toHaveLength(OPENED.length)
  for (const entry of accesses) {
    const { redirect } = await signIn(entry)
    const home = entry.role.startsWith("Élève")
      ? /^\/students/
      : entry.role.startsWith("Ens")
        ? /^\/teachers/
        : entry.role.startsWith("École")
          ? /^\/school-admin/
          : /second-factor|double/
    expect([entry.role, redirect]).toEqual([entry.role, expect.stringMatching(home)])
    expect((await signIn({ ...entry, pin: "2468" })).redirect).toBeUndefined()
  }
})

const SCREENS: Record<string, string[]> = {
  "Élève 3e (compte": [
    "/api/students",
    "/api/courses",
    "/api/student/fiches",
    "/api/students/classroom",
    "/api/students/recent-activity",
    "/api/salle-de-revision",
    "/api/profile",
  ],
  "Élève Tle D": ["/api/students", "/api/salle-de-revision", "/api/students/classroom"],
  "Enseignant (compte": [
    "/api/teachers",
    "/api/teachers/classrooms",
    "/api/teachers/menu",
    "/api/announcements",
    "/api/teachers/invite",
    "/api/profile",
  ],
  "École : chef": [
    "/api/school-admin/school",
    "/api/school-admin/classrooms",
    "/api/school-admin/teachers",
    "/api/school-admin/activity",
    "/api/school-admin/posters",
  ],
}
/** Un écran ouvert : 200 et des données, pas un renvoi ailleurs. */
const opens = async (client: Client, path: string): Promise<boolean> => {
  const { status, json } = await client.get<object>(path)
  return status === 200 && !("redirect" in json)
}

it.each(Object.entries(SCREENS))("%s : ses écrans répondent", async (role, paths) => {
  const { client } = await signIn(access(role))
  for (const path of paths) expect([path, await opens(client, path)]).toEqual([path, true])
})

it.each(["Équipe : administration", "Équipe : contenus", "Équipe : terrain"])(
  "%s : rien avant le double facteur, tout après",
  async (role) => {
    const { client } = await signIn(access(role))
    // La garde renvoie vers l'écran du double facteur, sans aucune donnée de l'accueil.
    for (const path of ["/api/teams", "/api/teams/accounts", "/api/profile"])
      expect([path, (await client.get(path)).json]).toEqual([path, { redirect: expect.stringMatching(/second-factor/) }])
    const { secret } = (await client.get<{ secret: string }>("/api/identity/second-factor/enrollment/new")).json
    const code = totpCode(secret, totpStep(new Date()))
    expect((await client.post("/api/identity/second-factor/enrollment", { code })).status).toBe(200)
    expect((await client.get("/api/teams")).json).toHaveProperty("inbox")
    if (!role.endsWith("administration")) return
    for (const path of [
      "accounts",
      "caisse",
      "dashboard",
      "dashboard/activity",
      "dashboard/health",
      "follow-ups",
      "imports",
      "notifications",
      "points-relais",
      "schools",
    ])
      expect([path, await opens(client, `/api/teams/${path}`)]).toEqual([path, true])
  },
)

it("un visiteur trouve les niveaux et le blog, et chaque image citée existe", async () => {
  const client = visitor()
  for (const path of ["/api/blog", "/api/niveaux", "/api/schools/search?q=ly"])
    expect([path, (await client.get(path)).status]).toEqual([path, 200])
  const images = await query<{ path: string }>(
    url,
    `SELECT '/api/blog/images/' || public_id AS path FROM article_images UNION ALL SELECT '/api/images/questions/' || public_id FROM question_images`,
  )
  expect(images).toHaveLength(3)
  const teacher = (await signIn(access("Enseignant (compte"))).client
  for (const { path } of images) expect([path, (await teacher.get(path)).status]).toEqual([path, 200])
  const blobs = await query<{ key: string; checksum: string }>(url, "SELECT key, checksum FROM active_storage_blobs")
  for (const { key, checksum } of blobs) {
    const bytes = readFileSync(join(config().storage.root, key.slice(0, 2), key.slice(2, 4), key))
    expect(createHash("md5").update(bytes).digest("base64")).toBe(checksum)
  }
})

it("les dates suivent le jour : passé passé, séance en cours, séance à venir, devoir en cours, année scolaire", async () => {
  const columns = await query<{ table: string }>(
    url,
    "SELECT quote_ident(table_name) AS table FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'created_at'",
  )
  for (const { table } of columns)
    expect([table, await query(url, `SELECT 1 FROM ${table} WHERE created_at > now() AT TIME ZONE 'UTC'`)]).toEqual([table, []])
  const [count] = await query<Record<string, number>>(
    url,
    `SELECT count(*) FILTER (WHERE closed_at IS NULL AND now() AT TIME ZONE 'UTC' BETWEEN starts_at AND ends_at)::int AS running,
            count(*) FILTER (WHERE starts_at > now() AT TIME ZONE 'UTC')::int AS coming FROM study_room_sessions`,
  )
  expect(count).toEqual({ running: 2, coming: 1 })
  expect((await query(url, "SELECT 1 FROM classroom_assignments WHERE due_on > current_date")).length).toBeGreaterThan(0)
  expect(await query(url, "SELECT DISTINCT school_year FROM classrooms WHERE archived_at IS NULL")).toContainEqual({
    school_year: SchoolYear.current(toCalendarDate(new Date())),
  })
})

it("l'an prochain aussi : l'année scolaire avance, les semaines restent des lundis", async () => {
  const { tables } = await transform(readTables(), new Date("2027-10-06T08:00:00Z"))
  const rows = (name: string) => tables.find((table) => table.name === name)?.rows ?? []
  expect(rows("classrooms").map((row) => row.school_year)).toContain("2027-2028")
  for (const row of rows("analytics_weekly_actives")) expect(new Date(String(row.week_start)).getUTCDay()).toBe(1)
  for (const table of tables)
    for (const row of table.rows)
      if (typeof row.created_at === "string")
        expect(Date.parse(`${row.created_at}Z`)).toBeLessThanOrEqual(Date.parse("2027-10-06T08:00:00Z"))
})
