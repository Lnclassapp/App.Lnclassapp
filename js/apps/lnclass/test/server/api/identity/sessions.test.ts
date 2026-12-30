import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { cookieJar, SESSION_COOKIE } from "@lnclass/rails-compat"
import { beforeAll, expect, it } from "vitest"
import type { SignInModel } from "#contracts/identity/sessions.ts"
import { t } from "#i18n/server.ts"
import { configure, keys } from "#server/config.ts"
import { incrementCounter } from "#server/infrastructure/shared/cache.ts"
import { type Client, clientFor, config, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  account,
  both,
  countSessions,
  deviceAccounts,
  ENTRY_ROUTES,
  enter,
  failedAttempts,
  from,
  fromIp,
  lock,
  MINUTE,
  RATE_LIMITED,
  SIGNED_IN,
  STUDENT_APP,
  signIn,
  TEACHER_APP,
  travel,
} from "./sign-in-support.ts"

withDatabase()
beforeAll(() => void testApp(ENTRY_ROUTES))

const EMPTY: SignInModel = { stage: "contact", contact: null, known: null, wrongApp: null, errors: {} }
const GENERIC = { base: ["Numéro ou code secret incorrect."] }
const HOMES = { student: "/students", teacher: "/teachers", school_admin: "/school-admin/classrooms" } as const
const login = (client: Client, search = "", options = {}) => client.get<SignInModel & { redirect?: string }>(`/api/login${search}`, options)
const clientSessions = async (userId: number) =>
  (await db().selectFrom("sessions").select("id").where("user_id", "=", userId).orderBy("id").execute()).map(({ id }) => id)
const setCookies = (headers: Headers, name: string) => headers.getSetCookie().filter((line) => line.startsWith(`${name}=`))

it(
  "la page demande le numéro seul",
  inRollback(async () => {
    const { status, json } = await login(visitor())
    expect([status, json]).toEqual([200, EMPTY])
  }),
)

it(
  "une personne connectée retrouve son accueil",
  inRollback(async () => {
    expect((await login(await signInAs("teacher"))).json).toEqual({ redirect: "/teachers" })
  }),
)

it(
  "un compte connecté perd aussi le numéro laissé par une invitation ; un visiteur va droit au code",
  inRollback(async () => {
    const invited = (client: Client) => {
      const jar = cookieJar(keys())
      client.cookies.set(
        SESSION_COOKIE,
        jar.writeEncrypted(SESSION_COOKIE, { session_id: "a".repeat(32), login_contact: "0701020304" }, undefined),
      )
      return client
    }
    const guest = invited(visitor())
    expect((await login(guest)).json).toEqual({ ...EMPTY, stage: "pin", contact: "0701020304" })
    const teacher = await signInAs("teacher")
    expect((await login(invited(teacher))).json).toEqual({ redirect: "/teachers" })
    teacher.cookies.delete("session_token")
    expect((await login(teacher)).json).toEqual(EMPTY)
  }),
)

it.each(Object.entries(HOMES) as [keyof typeof HOMES, string][])("numéro et code : %s arrive sur %s", (role, home) =>
  inRollback(async () => {
    const user = await account(role)
    const { status, json } = await signIn(visitor(), both(user))
    expect([status, json]).toEqual([200, { redirect: home, flash: SIGNED_IN }])
    expect(await countSessions(user.id)).toBe(1)
  })(),
)

it(
  "les indicatifs 00225 et 225 sont acceptés",
  inRollback(async () => {
    const { contact } = await account("teacher")
    for (const typed of [`00225 ${contact}`, `+225${contact}`])
      expect((await signIn(visitor(), { contact: typed, pin: "2468" })).json.redirect).toBe("/teachers")
  }),
)

it(
  "chaque connexion ouvre une nouvelle session et recharge le document",
  inRollback(async () => {
    const user = await account("student")
    const client = visitor()
    const first = await signIn(client, both(user))
    const before = [client.cookies.get(SESSION_COOKIE), client.cookies.get("session_token")]
    await signIn(client, both(user))
    expect(first.headers.get("X-Lnclass-Reload")).toBe("1")
    expect(client.cookies.get(SESSION_COOKIE)).not.toBe(before[0])
    expect(client.cookies.get("session_token")).not.toBe(before[1])
  }),
)

it(
  "ensemble, un code faux et un numéro inconnu reçoivent le même message ; le code ne revient jamais",
  inRollback(async () => {
    const { contact } = await account("student")
    const typed = ` 01 ${contact.slice(2)}`
    for (const sent of [contact, "0799999999", typed]) {
      const { status, json, text } = await signIn(visitor(), { contact: sent, pin: "1357" })
      expect([status, json]).toEqual([422, { ...EMPTY, stage: "both", contact: sent, errors: GENERIC }])
      expect(text).not.toContain("1357")
    }
  }),
)

it(
  "une direction archivée reçoit le refus d'un code faux avec son bon code",
  inRollback(async () => {
    const admin = await account("school_admin")
    const by = await create("users", { role: "team" })
    const archival = { archived_at: new Date(), archived_by_id: by.id }
    await db().updateTable("school_staffs").set(archival).where("user_id", "=", admin.id).execute()
    const { status, json } = await signIn(visitor(), both(admin))
    expect([status, json.errors]).toEqual([422, GENERIC])
    expect(await countSessions(admin.id)).toBe(0)
  }),
)

it(
  "un code mal formé se dit sous son champ",
  inRollback(async () => {
    const { status, json } = await signIn(visitor(), { contact: "0700000000", pin: "12" })
    expect([status, json.errors]).toEqual([422, { pin: ["Le code secret compte 4 chiffres."] }])
  }),
)

it(
  "un numéro verrouillé reçoit 429 et ce qu'il faut faire, ensemble comme à l'étape du code",
  inRollback(async () => {
    const { contact } = await account("student")
    await lock(contact)
    const errors = { base: [t("errors.locked.until_recovery")] }
    const together = await signIn(visitor(), { contact, pin: "2468" })
    expect([together.status, together.json]).toEqual([429, { ...EMPTY, stage: "both", contact, errors }])
    const client = visitor()
    await signIn(client, { contact })
    const alone = await signIn(client, { pin: "2468" })
    expect([alone.status, alone.json]).toEqual([429, { ...EMPTY, stage: "pin", contact, errors }])
  }),
)

it(
  "le sixième code faux de la minute, numéro et code ensemble, reçoit 429",
  inRollback(async () => {
    const wrong = { contact: "0700000000", pin: "1357" }
    for (let index = 0; index < 5; index++) expect((await signIn(visitor(), wrong)).status).toBe(422)
    const { status, json } = await signIn(visitor(), wrong)
    expect([status, json]).toEqual([429, { ...EMPTY, stage: "both", contact: "0700000000", errors: { base: [RATE_LIMITED] } }])
  }),
)

it(
  "un en-tête Forwarded différent à chaque essai ne remet pas le compteur à zéro : 429 au sixième code faux",
  inRollback(async () => {
    const statuses: number[] = []
    for (let index = 1; index <= 6; index++) {
      const headers = { "X-Forwarded-For": "41.66.1.2", Forwarded: `for=41.66.2.${index}` }
      // Un numéro neuf à chaque fois : seule l'adresse compte ici, pas le verrou du compte.
      statuses.push((await signIn(visitor(), { contact: `070000000${index}`, pin: "1357" }, { headers })).status)
    }
    expect(statuses).toEqual([422, 422, 422, 422, 422, 429])
  }),
)

it(
  "un numéro inscrit ouvre l'étape du code, sans nom ni rôle ; le bon code connecte et le journal le dit",
  inRollback(async () => {
    const teacher = await account("teacher", { last_name: "KOUASSI", first_name: "Aya" })
    const client = visitor()
    const sent = await signIn(client, { contact: teacher.contact })
    expect([sent.json, sent.headers.get("X-Lnclass-Reload")]).toEqual([{ redirect: "/login" }, null])
    const page = await login(client)
    expect(page.json).toEqual({ ...EMPTY, stage: "pin", contact: teacher.contact })
    expect(page.text).not.toMatch(/KOUASSI|Aya|teacher/i)

    expect((await signIn(client, { pin: "2468" })).json).toEqual({ redirect: "/teachers", flash: SIGNED_IN })
    expect(await countSessions(teacher.id)).toBe(1)
    expect((await events("login_succeeded")).map((event) => event.user_id)).toEqual([teacher.id])
  }),
)

it(
  "un numéro sans compte le dit ; « Ce n'est pas mon numéro » l'oublie et le remet dans le champ",
  inRollback(async () => {
    const client = visitor()
    expect((await signIn(client, { contact: "0799999999" })).json).toEqual({ redirect: "/login" })
    expect((await login(client)).json).toEqual({ ...EMPTY, stage: "new_account", contact: "0799999999" })
    expect((await login(client, "?fresh=1")).json).toEqual({ ...EMPTY, contact: "0799999999" })
    expect((await login(client)).json).toEqual(EMPTY)
  }),
)

it(
  "l'équipe passe par le second facteur après le bon code, et peut se déconnecter avant",
  inRollback(async () => {
    const member = await account("team")
    const client = visitor()
    await signIn(client, { contact: member.contact })
    expect((await login(client)).json.stage).toBe("pin")
    expect((await signIn(client, { pin: "2468" })).json.redirect).toMatch(/^\/identity\/second-factor\//)
    expect((await client.delete("/api/session")).json).toMatchObject({ redirect: "/" })
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "un code faux sur un numéro inscrit : « Code secret incorrect », compté, le numéro reste affiché",
  inRollback(async () => {
    const { contact } = await account("student")
    const client = visitor()
    await signIn(client, { contact })
    const { status, json, text } = await signIn(client, { pin: "1357" })
    expect([status, json]).toEqual([422, { ...EMPTY, stage: "pin", contact, errors: { pin: ["Code secret incorrect."] } }])
    // Le numéro, tiré au sort, peut contenir ces chiffres : lui seul est mis à part.
    expect(text.replaceAll(contact, "")).not.toContain("1357")
    expect(await failedAttempts(contact)).toBe(1)
  }),
)

it(
  "cinq codes faux d'une adresse, /student compris, refusent même le bon code",
  inRollback(async () => {
    for (let index = 0; index < 2; index++) await enter(visitor(), both(await account("student"), "1357"))
    const client = visitor()
    for (let index = 0; index < 3; index++) {
      await signIn(client, { contact: (await account("student")).contact })
      expect((await signIn(client, { pin: "1357" })).status).toBe(422)
    }
    await signIn(client, { contact: (await account("student")).contact })
    const { status, json } = await signIn(client, { pin: "2468" })
    expect([status, json.stage, json.errors]).toEqual([429, "pin", { base: [RATE_LIMITED] }])
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "120 numéros par minute et par adresse, /login et /student ensemble, puis 429 ; une autre adresse passe",
  inRollback(async () => {
    const client = visitor()
    const number = (prefix: string, index: number) => `${prefix}${String(index).padStart(8, "0")}`
    for (let index = 0; index < 60; index++) {
      expect((await signIn(client, { contact: number("07", index) })).status).toBe(200)
      expect((await enter(client, { contact: number("05", index) })).status).toBe(200)
    }
    const { status, json } = await signIn(client, { contact: "0799999999" })
    expect([status, json]).toEqual([429, { ...EMPTY, contact: "0799999999", errors: { base: [RATE_LIMITED] } }])
    expect((await signIn(client, { contact: "0799999999" }, fromIp("41.66.0.1"))).status).toBe(200)
  }),
)

it(
  "600 numéros par heure et par adresse, puis 429, même une minute plus tard",
  inRollback(async () => {
    await incrementCounter("rate-limit:identity/number_entries_hourly:hourly:127.0.0.1", 599, { expiresInMs: 60 * MINUTE })
    expect((await signIn(visitor(), { contact: "0799999999" })).status).toBe(200)
    travel(2 * MINUTE)
    expect((await signIn(visitor(), { contact: "0799999999" })).status).toBe(429)
  }),
)

it(
  "un code sans numéro gardé ramène au numéro, « a expiré »",
  inRollback(async () => {
    expect((await signIn(visitor(), { pin: "2468" })).json).toEqual({
      redirect: "/login",
      flash: { kind: "alert", message: "Votre connexion a expiré. Saisissez de nouveau votre numéro." },
    })
  }),
)

it(
  "un numéro gardé plus de 30 minutes s'oublie",
  inRollback(async () => {
    const { contact } = await account("student")
    const client = visitor()
    await signIn(client, { contact })
    travel(31 * MINUTE)
    expect((await login(client)).json).toEqual(EMPTY)
  }),
)

it.each([
  ["0901020304", "Le numéro compte 10 chiffres et commence par 01, 05 ou 07."],
  ["", "Saisissez votre numéro de téléphone."],
])("numéro « %s » : refusé sous son champ", (contact, message) =>
  inRollback(async () => {
    const { status, json } = await signIn(visitor(), { contact })
    expect([status, json.stage, json.errors]).toEqual([422, "contact", { contact: [message] }])
  })(),
)

it(
  "un envoi vide répond 400",
  inRollback(async () => {
    expect((await signIn(visitor(), {})).status).toBe(400)
  }),
)

it(
  "se déconnecter ferme la session, vide le cache et l'abonnement de cet appareil seulement ; l'appareil reste reconnu",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    await signIn(client, both(student))
    const mine = (await clientSessions(student.id))[0] ?? 0
    await clientFor(student)
    const other = (await clientSessions(student.id)).find((id) => id !== mine) ?? 0
    await create("push_subscriptions", { user_id: student.id, session_id: mine })
    const kept = await create("push_subscriptions", { user_id: student.id, session_id: other })
    const device = client.cookies.get("device_token")

    const { json, headers } = await client.delete("/api/session")

    expect(json).toEqual({ redirect: "/", flash: { kind: "notice", message: "Vous êtes déconnecté" } })
    expect(headers.get("X-Lnclass-Reload")).toBe("1")
    expect(await clientSessions(student.id)).toEqual([other])
    expect((await db().selectFrom("push_subscriptions").select("id").execute()).map(({ id }) => id)).toEqual([kept.id])
    expect([client.cookies.has("session_token"), client.cookies.get("device_token")]).toEqual([false, device])
    expect(await deviceAccounts()).toHaveLength(1)
    expect((await visitor().delete("/api/session")).status).toBe(401)
  }),
)

it(
  "vider le cache du navigateur : le cache seul, jamais les copies gardées hors ligne, et la session reste ouverte",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    await signIn(client, both(student))
    for (const someone of [client, visitor()]) {
      const { status, headers } = await someone.post("/api/session/cache")
      expect([status, headers.get("Clear-Site-Data")]).toEqual([204, '"cache"'])
    }
    expect(await clientSessions(student.id)).toHaveLength(1)
  }),
)

// Les deux coques Android, reconnues par leur User-Agent.
const SITE = "https://lnclass.com"
const STORES = { student: "https://play.google.com/store/apps/details?id=a", teacher: "https://play.google.com/store/apps/details?id=b" }
const [STUDENTS, TEACHERS] = ["android_student", "android_teacher"] as const
it.each([
  [STUDENTS, "teacher", TEACHERS, false, SITE],
  [STUDENTS, "teacher", TEACHERS, true, STORES.teacher],
  [STUDENTS, "team", "web", true, SITE],
  [STUDENTS, "school_admin", "web", true, SITE],
  [TEACHERS, "student", STUDENTS, false, SITE],
  [TEACHERS, "student", STUDENTS, true, STORES.student],
  [TEACHERS, "school_admin", "web", true, SITE],
] as const)("dans %s, le compte %s est renvoyé vers %s, sans session (apps publiées : %s)", (shell, role, app, published, url) =>
  inRollback(async () => {
    const { apps } = config().android
    const store = (name: "student" | "teacher") => ({ ...apps[name], storeUrl: published ? STORES[name] : null })
    configure({ ...config(), android: { ...config().android, apps: { student: store("student"), teacher: store("teacher") } } })
    try {
      const client = visitor()
      const { status, json } = await signIn(client, both(await account(role)), from(shell === STUDENTS ? STUDENT_APP : TEACHER_APP))
      expect([status, json]).toEqual([422, { ...EMPTY, stage: "both", wrongApp: { shell, app, url } }])
      expect([await countSessions(), client.cookies.has("session_token")]).toEqual([0, false])
    } finally {
      configure(null)
    }
  })(),
)

it(
  "le numéro d'abord dans l'app des élèves : le bon code d'un enseignant est refusé, le numéro oublié",
  inRollback(async () => {
    const client = visitor()
    await signIn(client, { contact: (await account("teacher")).contact }, from(STUDENT_APP))
    const { status, json } = await signIn(client, { pin: "2468" }, from(STUDENT_APP))
    expect([status, json]).toEqual([422, { ...EMPTY, wrongApp: { shell: STUDENTS, app: TEACHERS, url: SITE } }])
    expect(await countSessions()).toBe(0)
    expect((await login(client)).json).toEqual(EMPTY)
  }),
)

it(
  "dans une coque, un code faux ne dit rien du rôle ; le bon rôle entre",
  inRollback(async () => {
    const users = [await account("student"), await account("teacher"), await account("school_admin")]
    let index = 0
    for (const agent of [STUDENT_APP, TEACHER_APP])
      for (const user of users) {
        const { headers } = fromIp(`41.66.0.${++index}`)
        const { status, json } = await signIn(visitor(), both(user, "1357"), { headers: { ...headers, "User-Agent": agent } })
        expect([status, json.errors, json.wrongApp]).toEqual([422, GENERIC, null])
      }
    const [student, teacher] = users
    if (!student || !teacher) throw new Error("comptes absents")
    expect((await signIn(visitor(), both(student), from(STUDENT_APP))).json.redirect).toBe("/students")
    expect((await signIn(visitor(), both(teacher), from(TEACHER_APP))).json.redirect).toBe("/teachers")
  }),
)

it(
  "l'invitation à une salle de révision ramène l'élève à la salle, et s'oublie si un enseignant se connecte",
  inRollback(async () => {
    const NAME = "pending_study_room_invitation"
    const invited = () => {
      const client = visitor()
      client.cookies.set(NAME, cookieJar(keys()).writeEncrypted(NAME, "abcd1234", undefined))
      return client
    }
    const student = invited()
    expect((await signIn(student, both(await account("student")))).json).toEqual({ redirect: "/salle-de-revision/rejoindre" })
    expect(student.cookies.has(NAME)).toBe(true)
    const teacher = invited()
    expect((await signIn(teacher, both(await account("teacher")))).json.redirect).toBe("/teachers")
    expect(teacher.cookies.has(NAME)).toBe(false)
  }),
)

it(
  "se connecter retient le compte : un jeton opaque et signé, dont seule l'empreinte est gardée",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    const { headers } = await signIn(client, both(student))
    const [line = ""] = setCookies(headers, "device_token")
    expect(line).toMatch(/httponly/i)
    expect(line).toMatch(/samesite=lax/i)
    expect(line).toMatch(/expires=/i)
    const token = cookieJar(keys()).readSigned("device_token", client.cookies.get("device_token"))
    expect(token).toMatch(/^[\w-]{20,}$/)
    const devices = await db().selectFrom("known_devices").select("token_digest").execute()
    expect(devices).toHaveLength(1)
    expect(devices[0]?.token_digest).not.toBe(token)
    expect((await deviceAccounts()).map(({ user_id }) => user_id)).toEqual([student.id])
  }),
)

it(
  "un second compte sur le même navigateur : un appareil, deux comptes ; un échec ne retient rien",
  inRollback(async () => {
    const client = visitor()
    const failed = await signIn(client, both(await account("student"), "0000"))
    expect([setCookies(failed.headers, "device_token"), await deviceAccounts()]).toEqual([[], []])
    for (let index = 0; index < 2; index++) {
      await signIn(client, both(await account("student")))
      await client.delete("/api/session")
    }
    const accounts = await deviceAccounts()
    expect([accounts.length, new Set(accounts.map((row) => row.known_device_id)).size]).toEqual([2, 1])
  }),
)
