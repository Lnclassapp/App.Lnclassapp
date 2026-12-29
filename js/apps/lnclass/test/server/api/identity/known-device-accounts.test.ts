import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { MaskedContact } from "@lnclass/domain/identity/entities/masked-contact"
import { beforeAll, expect, it } from "vitest"
import { t } from "#i18n/server.ts"
import { type Client, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  account,
  both,
  clearCache,
  countSessions,
  deviceAccounts,
  ENTRY_ROUTES,
  enter,
  failedAttempts,
  from,
  publicIdOf,
  RATE_LIMITED,
  remember,
  type SignInReply,
  STUDENT_APP,
  signIn,
} from "./sign-in-support.ts"

withDatabase()
beforeAll(() => void testApp(ENTRY_ROUTES))

const DAY = 86_400_000
const login = (client: Client, search = "") => client.get<SignInReply>(`/api/login${search}`)
const greeted = ({ json }: { json: SignInReply }) => json.known?.account.firstName
const isUncached = (headers: Headers) => headers.get("cache-control")?.includes("no-store")
const shown = async (user: { id: number; first_name: string; contact: string }) => ({
  publicId: await publicIdOf(user),
  firstName: user.first_name,
  initial: user.first_name.slice(0, 1),
  maskedContact: MaskedContact.of(user.contact),
})
/** Un compte gardé par un autre appareil que celui du test. */
async function foreignAccount(user: { id: number }): Promise<{ public_id: string; known_device_id: number }> {
  const device = await create("known_devices", { token_digest: "d".repeat(64), created_at: new Date() })
  return create("known_device_accounts", { known_device_id: device.id, user_id: user.id, last_used_at: new Date(), created_at: new Date() })
}

it(
  "un appareil reconnu montre le prénom et le numéro masqué, jamais le numéro ni le nom, hors de tout cache",
  inRollback(async () => {
    const student = await account("student", { first_name: "Awa", last_name: "KOUASSI" })
    const client = visitor()
    await remember(client, student)
    const { json, text, headers } = await login(client)
    const known = { account: await shown(student), others: [] }
    expect(json).toEqual({ stage: "known", contact: null, known, wrongApp: null, errors: {} })
    expect(isUncached(headers)).toBe(true)
    expect(text).not.toMatch(new RegExp(`${student.contact}|KOUASSI`))
  }),
)

it.each([
  ["/api/login", "/api/session", "student", "/students"],
  ["/api/student", "/api/student", "student", "/students"],
  ["/api/teacher", "/api/teacher", "teacher", "/teachers"],
  ["/api/login", "/api/session", "school_admin", "/school-admin/classrooms"],
] as const)("%s : le bon code connecte sans le numéro (%s, %s)", (page, action, role, home) =>
  inRollback(async () => {
    const user = await account(role, { first_name: "Moussa" })
    const client = visitor()
    await remember(client, user)
    const before = await client.get<SignInReply>(page)
    expect([greeted(before), isUncached(before.headers)]).toEqual(["Moussa", true])
    const { json } = await client.post<SignInReply>(action, { device_account: await publicIdOf(user), pin: "2468" })
    expect(json.redirect).toBe(home)
    expect(await countSessions(user.id)).toBe(1)
    expect((await client.get<SignInReply>(page)).json).toEqual({ redirect: home })
  })(),
)

it(
  "un membre de l'équipe donne son second facteur après le code",
  inRollback(async () => {
    const member = await account("team")
    const client = visitor()
    await signIn(client, both(member))
    // Le compte n'est retenu qu'après le second facteur ; ici, il l'est déjà.
    expect(await deviceAccounts()).toEqual([])
    const student = await account("student")
    await remember(client, student)
    const { known_device_id } = (await deviceAccounts())[0] ?? { known_device_id: 0 }
    await create("known_device_accounts", { known_device_id, user_id: member.id, last_used_at: new Date(), created_at: new Date() })
    const { json } = await signIn(client, { device_account: await publicIdOf(member), pin: "2468" })
    expect(json.redirect).toMatch(/^\/identity\/second-factor\//)
  }),
)

it(
  "un code vide ou trop court se dit avec les mots du compte connu, comme en Rails",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    await remember(client, student)
    const pinErrors = async (pin: string) => (await signIn(client, { device_account: await publicIdOf(student), pin })).json.errors.pin
    expect(await pinErrors("")).toEqual(["doit être rempli(e)"])
    expect(await pinErrors("12")).toEqual(["Le code secret compte 4 chiffres."])
  }),
)

it(
  "sans cookie d'appareil, le code d'un compte connu ramène au numéro",
  inRollback(async () => {
    expect((await signIn(visitor(), { device_account: "AcCoUnT0000001", pin: "2468" })).json).toEqual({ redirect: "/login" })
    expect((await enter(visitor(), { device_account: "AcCoUnT0000001", pin: "2468" })).json).toEqual({ redirect: "/student" })
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "dans l'app des élèves, l'élève retenu entre ; l'enseignant retenu est renvoyé à son app",
  inRollback(async () => {
    const [student, teacher] = [await account("student"), await account("teacher")]
    const client = visitor()
    await remember(client, teacher)
    await remember(client, student)
    const entered = await signIn(client, { device_account: await publicIdOf(student), pin: "2468" }, from(STUDENT_APP))
    expect(entered.json.redirect).toBe("/students")
    await client.delete("/api/session")
    const body = { device_account: await publicIdOf(teacher), pin: "2468" }
    const refused = await signIn(client, body, from(STUDENT_APP))
    expect([refused.status, refused.json.stage, refused.json.wrongApp?.app]).toEqual([422, "contact", "android_teacher"])
    const atStudent = await enter(client, body, from(STUDENT_APP))
    expect([atStudent.status, atStudent.json]).toEqual([
      422,
      {
        stage: "contact",
        contact: null,
        known: null,
        linkToken: null,
        preview: null,
        errors: { base: [t("identity.student_entries.create.wrong_app")] },
      },
    ])
    expect(await countSessions(teacher.id)).toBe(0)
  }),
)

it(
  "au-delà de 120 entrées par minute, le refus se dit sur l'écran reconnu ; sans l'appareil, on revient au numéro",
  inRollback(async () => {
    const student = await account("student", { first_name: "Awa" })
    const client = visitor()
    await remember(client, student)
    for (let index = 0; index < 120; index++) await signIn(visitor(), { contact: `07${String(index).padStart(8, "0")}` })
    const body = { device_account: await publicIdOf(student), pin: "2468" }
    for (const reply of [await signIn(client, body), await enter(client, body)])
      expect([reply.status, reply.json.known?.account.firstName, reply.json.errors]).toEqual([429, "Awa", { base: [RATE_LIMITED] }])
    client.cookies.delete("device_token")
    expect((await signIn(client, body)).json).toEqual({ redirect: "/login" })
  }),
)

it.each([
  ["/login", signIn],
  ["/student", enter],
] as const)("%s : un code faux répond 422 sur le même écran, compté, sans rien révéler", (_path, send) =>
  inRollback(async () => {
    const student = await account("student", { first_name: "Awa" })
    const client = visitor()
    await remember(client, student)
    const { status, json, text, headers } = await send(client, { device_account: await publicIdOf(student), pin: "1357" })
    expect([status, json.stage, json.known, json.errors]).toEqual([
      422,
      "known",
      { account: await shown(student), others: [] },
      { pin: ["Code secret incorrect."] },
    ])
    expect(isUncached(headers)).toBe(true)
    expect(text).not.toMatch(new RegExp(`${student.contact}|1357`))
    expect(await failedAttempts(student.contact)).toBe(1)
  })(),
)

it(
  "cinq codes faux verrouillent le compte, même pour le bon code ensuite",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    await remember(client, student)
    const device_account = await publicIdOf(student)
    for (let index = 0; index < 5; index++) await signIn(client, { device_account, pin: "1357" })
    await clearCache()
    const { status, json } = await signIn(client, { device_account, pin: "2468" })
    expect([status, json.stage, json.errors]).toEqual([429, "known", { base: [t("errors.locked.until_recovery")] }])
    expect(await countSessions(student.id)).toBe(0)
  }),
)

it(
  "le plafond des codes faux par adresse est celui de l'écran du numéro",
  inRollback(async () => {
    const student = await account("student")
    const client = visitor()
    await remember(client, student)
    const body = { device_account: await publicIdOf(student), pin: "1357" }
    for (let index = 0; index < 5; index++) expect((await signIn(client, body)).status).toBe(422)
    const { status, json } = await signIn(client, body)
    expect([status, json.errors]).toEqual([429, { base: [RATE_LIMITED] }])
  }),
)

it(
  "le compte d'un autre appareil vaut un code faux : ni session, ni essai compté",
  inRollback(async () => {
    const client = visitor()
    await remember(client, await account("student"))
    const theirs = await account("student")
    const { public_id } = await foreignAccount(theirs)
    const { status, json } = await signIn(client, { device_account: public_id, pin: "2468" })
    expect([status, json.errors]).toEqual([422, { pin: ["Code secret incorrect."] }])
    expect([await countSessions(theirs.id), await failedAttempts(theirs.contact)]).toEqual([0, 0])
  }),
)

it(
  "un jeton d'appareil forgé, ou inutilisé depuis 90 jours, montre l'écran du numéro et s'efface",
  inRollback(async () => {
    const forged = visitor()
    forged.cookies.set("device_token", "forged")
    expect((await login(forged)).json.stage).toBe("contact")
    expect(forged.cookies.has("device_token")).toBe(false)

    const client = visitor()
    await remember(client, await account("student"))
    await db()
      .updateTable("known_device_accounts")
      .set({ last_used_at: new Date(Date.now() - 91 * DAY) })
      .execute()
    expect((await login(client)).json.stage).toBe("contact")
  }),
)

it(
  "« Changer de compte » : le dernier d'abord, ?account= montre l'autre, un inconnu vaut le dernier, ?fresh=1 garde les comptes",
  inRollback(async () => {
    const [awa, koffi] = [await account("student", { first_name: "Awa" }), await account("student", { first_name: "Koffi" })]
    const client = visitor()
    await remember(client, awa)
    await remember(client, koffi)
    expect((await login(client)).json.known).toEqual({ account: await shown(koffi), others: [await shown(awa)] })
    expect((await login(client, `?account=${await publicIdOf(awa)}`)).json.known).toEqual({
      account: await shown(awa),
      others: [await shown(koffi)],
    })
    expect(greeted(await login(client, "?account=nope"))).toBe("Koffi")
    expect((await login(client, "?fresh=1")).json.stage).toBe("contact")
    expect(await deviceAccounts()).toHaveLength(2)
  }),
)

it(
  "« Oublier cet appareil » retire le compte montré seulement ; le dernier efface le cookie",
  inRollback(async () => {
    const [awa, koffi] = [await account("student", { first_name: "Awa" }), await account("student", { first_name: "Koffi" })]
    const client = visitor()
    await remember(client, awa)
    await remember(client, koffi)
    const forget = async (user: { id: number }) => client.delete(`/api/known_device_accounts/${await publicIdOf(user)}`)
    const forgotten = { redirect: "/login", flash: { kind: "notice", message: "Cet appareil ne propose plus ce compte." } }
    expect((await forget(koffi)).json).toEqual(forgotten)
    expect(greeted(await login(client))).toBe("Awa")
    expect((await forget(awa)).json).toEqual(forgotten)
    expect(client.cookies.has("device_token")).toBe(false)
    expect((await login(client)).json.stage).toBe("contact")
    expect(await db().selectFrom("known_devices").select("id").execute()).toEqual([])
  }),
)

it(
  "oublier le compte d'un autre appareil ne retire rien",
  inRollback(async () => {
    const client = visitor()
    await remember(client, await account("student"))
    const { public_id, known_device_id } = await foreignAccount(await account("student"))
    expect((await client.delete(`/api/known_device_accounts/${public_id}`)).status).toBe(200)
    expect((await deviceAccounts()).filter((row) => row.known_device_id === known_device_id)).toHaveLength(1)
  }),
)

it(
  "un jeton posé d'avance par un tiers est renouvelé à la connexion et ne retrouve aucun compte",
  inRollback(async () => {
    const client = visitor()
    client.sign("device_token", "planted-by-an-attacker")
    const planted = client.cookies.get("device_token") ?? ""
    await remember(client, await account("student"))
    expect(client.cookies.get("device_token")).not.toBe(planted)
    const attacker = visitor()
    attacker.cookies.set("device_token", planted)
    expect((await login(attacker)).json.stage).toBe("contact")
    expect(await deviceAccounts()).toHaveLength(1)
  }),
)

it(
  "le jeton change à chaque connexion : même appareil, mêmes comptes, et l'ancien jeton est mort",
  inRollback(async () => {
    const client = visitor()
    await remember(client, await account("student", { first_name: "Awa" }))
    const old = client.cookies.get("device_token") ?? ""
    await remember(client, await account("student", { first_name: "Binta" }))
    expect(client.cookies.get("device_token")).not.toBe(old)
    const rows = await deviceAccounts()
    expect([rows.length, new Set(rows.map((row) => row.known_device_id)).size]).toEqual([2, 1])
    expect(greeted(await login(client))).toBe("Binta")
    client.cookies.set("device_token", old)
    expect((await login(client)).json.stage).toBe("contact")
  }),
)
