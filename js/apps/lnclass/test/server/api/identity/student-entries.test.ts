import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import { t } from "#i18n/server.ts"
import { type Client, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  account,
  both,
  countSessions,
  ENTRY_ROUTES,
  enter,
  failedAttempts,
  from,
  lock,
  MINUTE,
  RATE_LIMITED,
  SIGNED_IN,
  STUDENT_APP,
  type StudentReply,
  signIn,
  travel,
} from "./sign-in-support.ts"

withDatabase()
beforeAll(() => void testApp(ENTRY_ROUTES))

const EMPTY: StudentEntryModel = { stage: "contact", contact: null, known: null, linkToken: null, preview: null, errors: {} }
const NEW = "0101020304"
const page = (client: Client, search = "") => client.get<StudentReply>(`/api/student${search}`)
const wrongPin = { pin: ["Code secret incorrect."] }
const locked = { base: [t("errors.locked.until_recovery")] }
const numbered = (prefix: string, index: number) => `${prefix}${String(index).padStart(8, "0")}`
/** Le parcours réel : le numéro seul, puis le code seul (le numéro est gardé en session). */
async function walk(client: Client, contact: string, pin: string, extra: object = {}) {
  const sent = await enter(client, { contact, ...extra })
  return sent.json.redirect === "/student" ? enter(client, { pin, ...extra }) : sent
}
async function openClassroom() {
  const school = await create("schools", { name: "Collège Notre-Dame de la Paix" })
  const { link_token } = await create("classrooms", { school_id: school.id, name: "6e 1" })
  return { link_token, preview: { classroomName: "6e 1", schoolName: school.name } }
}

it(
  "l'entrée demande le numéro seul, vide, même « fraîche »",
  inRollback(async () => {
    for (const search of ["", "?fresh=1"]) expect((await page(visitor(), search)).json).toEqual(EMPTY)
  }),
)

it(
  "ouvrir l'entrée écrit signup_started, une fois par visiteur et par jour ; un connecté n'écrit rien",
  inRollback(async () => {
    const client = visitor()
    client.sign("lnc_origin", { v: "0b9d2f43-7b1e-4c7e-9a55-3f0b7f6d1c11", s: "whatsapp", c: null, t: "2026-11-01" })
    await page(client)
    await page(client)
    const facts = await events("signup_started")
    expect(facts.map(({ properties }) => properties)).toEqual([{ source: "whatsapp", flow: "entry" }])
  }),
)

it.each([
  ["student", "/students"],
  ["teacher", "/teachers"],
] as const)("un compte %s inscrit entre par son numéro puis son code, et le journal le dit", (role, home) =>
  inRollback(async () => {
    const user = await account(role, { last_name: "KOUAME" })
    const client = visitor()
    expect((await enter(client, { contact: user.contact.replace(/(\d{2})(?=\d)/g, "$1 ") })).json).toEqual({ redirect: "/student" })
    const step = await page(client)
    expect(step.json).toEqual({ ...EMPTY, stage: "pin", contact: user.contact })
    expect(step.text).not.toContain("KOUAME")
    expect((await enter(client, { pin: "2468" })).json).toEqual({ redirect: home, flash: SIGNED_IN })
    expect((await events("login_succeeded")).map((event) => event.user_id)).toEqual([user.id])
  })(),
)

it(
  "un code faux : « Code secret incorrect », compté, sans session",
  inRollback(async () => {
    const { contact } = await account("student")
    const { status, json } = await walk(visitor(), contact, "1111")
    expect([status, json]).toEqual([422, { ...EMPTY, stage: "pin", contact, errors: wrongPin }])
    expect([await failedAttempts(contact), await countSessions()]).toEqual([1, 0])
  }),
)

it(
  "un numéro inconnu tape son code une fois, puis passe à l'inscription ; l'entrée confirmée n'est plus redemandée",
  inRollback(async () => {
    const client = visitor()
    expect((await enter(client, { contact: NEW })).json).toEqual({ redirect: "/student" })
    expect((await page(client)).json).toEqual({ ...EMPTY, stage: "new_account", contact: NEW })
    const { json, text } = await enter(client, { pin: "1357" })
    expect(json).toEqual({ redirect: "/student-signup" })
    expect(text).not.toContain("1357")
    expect((await page(client)).json).toEqual({ redirect: "/student-signup" })
  }),
)

it(
  "un code mal formé sur « Nouveau sur Lnclass » est refusé et n'ouvre pas l'inscription",
  inRollback(async () => {
    const client = visitor()
    const { status, json } = await walk(client, NEW, "13")
    const errors = { pin: ["Le code secret compte 4 chiffres."] }
    expect([status, json]).toEqual([422, { ...EMPTY, stage: "new_account", contact: NEW, errors }])
    expect((await page(client)).json.stage).toBe("new_account")
  }),
)

it(
  "un numéro devenu inscrit entre-temps : une connexion, jamais un second compte",
  inRollback(async () => {
    const client = visitor()
    await enter(client, { contact: NEW })
    await account("student", { contact: NEW })
    expect((await enter(client, { pin: "2468" })).json.redirect).toBe("/students")
    expect(await db().selectFrom("users").select("id").where("contact", "=", NEW).execute()).toHaveLength(1)
  }),
)

it(
  "numéro et code ensemble : un numéro inconnu passe droit à l'inscription",
  inRollback(async () => {
    expect((await enter(visitor(), { contact: NEW, pin: "1357" })).json).toEqual({ redirect: "/student-signup" })
  }),
)

it(
  "l'écran « pas de compte » de /login mène à « Nouveau sur Lnclass », numéro repris ; ?fresh=1 l'oublie et le remet dans le champ",
  inRollback(async () => {
    const client = visitor()
    await signIn(client, { contact: NEW })
    expect((await page(client)).json).toMatchObject({ stage: "new_account", contact: NEW })
    expect((await page(client, "?fresh=1")).json).toEqual({ ...EMPTY, contact: NEW })
    expect((await page(client)).json).toEqual(EMPTY)
  }),
)

it(
  "par le lien d'une classe : elle est montrée, et le nouveau s'inscrit dans cette classe",
  inRollback(async () => {
    const { link_token, preview } = await openClassroom()
    const client = visitor()
    expect((await page(client, `?link=${link_token}`)).json).toEqual({ ...EMPTY, linkToken: link_token, preview })
    await enter(client, { contact: NEW, link_token })
    expect((await page(client)).json).toEqual({ ...EMPTY, stage: "new_account", contact: NEW, linkToken: link_token, preview })
    expect((await enter(client, { pin: "1357", link_token })).json).toEqual({ redirect: `/c/${link_token}` })
  }),
)

it(
  "un élève inscrit, entré par le lien, revient au lien sans message ; un enseignant retrouve son accueil",
  inRollback(async () => {
    const { link_token } = await openClassroom()
    const student = await walk(visitor(), (await account("student")).contact, "2468", { link_token })
    expect(student.json).toEqual({ redirect: `/c/${link_token}` })
    const teacher = await walk(visitor(), (await account("teacher")).contact, "2468", { link_token })
    expect(teacher.json).toEqual({ redirect: "/teachers", flash: SIGNED_IN })
  }),
)

it(
  "un lien de classe inconnu est oublié sans rien dire",
  inRollback(async () => {
    expect((await page(visitor(), "?link=abcdef012345")).json).toEqual(EMPTY)
  }),
)

it(
  "60 nouveaux élèves (deux envois chacun) passent depuis une adresse ; le 121e envoi reçoit 429",
  inRollback(async () => {
    for (let index = 0; index < 60; index++)
      expect((await walk(visitor(), numbered("01", index), "1357")).json.redirect).toBe("/student-signup")
    const { status, json } = await enter(visitor(), { contact: "0199999999" })
    expect([status, json]).toEqual([429, { ...EMPTY, contact: "0199999999", errors: { base: [RATE_LIMITED] } }])
  }),
)

it(
  "5 codes faux d'une adresse passent en 422 ; le 6e essai, même juste, reçoit 429, ici comme sur /login",
  inRollback(async () => {
    for (let index = 0; index < 5; index++) expect((await walk(visitor(), (await account("student")).contact, "1111")).status).toBe(422)
    const { contact } = await account("student")
    const { status, json } = await walk(visitor(), contact, "2468")
    expect([status, json]).toEqual([429, { ...EMPTY, stage: "pin", contact, errors: { base: [RATE_LIMITED] } }])
    expect((await signIn(visitor(), { contact, pin: "2468" })).status).toBe(429)
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "3 codes faux sur /login puis 2 sur /student verrouillent le même compte",
  inRollback(async () => {
    const student = await account("student")
    for (let index = 0; index < 3; index++) await signIn(visitor(), both(student, "1111"))
    for (let index = 0; index < 2; index++) {
      travel(61_000)
      expect((await walk(visitor(), student.contact, "1111")).status).toBe(422)
    }
    travel(61_000)
    const { status, json } = await walk(visitor(), student.contact, "2468")
    expect([status, json.errors]).toEqual([429, locked])
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "11 numéros inconnus ne comptent pas comme des codes faux ; un numéro verrouillé reçoit 429",
  inRollback(async () => {
    for (let index = 0; index < 11; index++) expect((await walk(visitor(), numbered("01", index), "1357")).status).toBe(200)
    const { contact } = await account("student")
    await lock(contact)
    const { status, json } = await walk(visitor(), contact, "2468")
    expect([status, json]).toEqual([429, { ...EMPTY, stage: "pin", contact, errors: locked }])
  }),
)

it(
  "dans l'app des élèves, le compte d'un enseignant est refusé, sans session, l'entrée oubliée",
  inRollback(async () => {
    const { contact } = await account("teacher")
    const client = visitor()
    await enter(client, { contact }, from(STUDENT_APP))
    const { status, json } = await enter(client, { pin: "2468" }, from(STUDENT_APP))
    expect([status, json]).toEqual([422, { ...EMPTY, errors: { base: [t("identity.student_entries.create.wrong_app")] } }])
    expect([await countSessions(), client.cookies.has("session_token")]).toEqual([0, false])
    expect((await page(client)).json).toEqual(EMPTY)
  }),
)

it(
  "un numéro gardé 30 minutes, pas plus ; un code sans numéro gardé ramène à l'entrée, « a expiré »",
  inRollback(async () => {
    const { contact } = await account("student")
    const client = visitor()
    await enter(client, { contact })
    travel(29 * MINUTE)
    expect((await page(client)).json.stage).toBe("pin")
    travel(2 * MINUTE)
    const expired = { redirect: "/student", flash: { kind: "alert", message: t("identity.student_entries.create.expired") } }
    expect((await enter(client, { pin: "2468" })).json).toEqual(expired)
    expect((await page(client)).json).toEqual(EMPTY)
    expect((await enter(visitor(), { pin: "1357" })).json).toEqual(expired)
    expect(await countSessions()).toBe(0)
  }),
)

it(
  "un numéro hors format est refusé sous son champ ; un code trop court envoyé avec le numéro se dit en alerte",
  inRollback(async () => {
    const badNumber = await enter(visitor(), { contact: "0901020304" })
    expect([badNumber.status, badNumber.json.contact, Object.keys(badNumber.json.errors)]).toEqual([422, "0901020304", ["contact"]])
    const badPin = await enter(visitor(), { contact: NEW, pin: "13" })
    expect([badPin.status, badPin.json.stage, badPin.json.errors.base]).toEqual([422, "contact", ["Le code secret compte 4 chiffres."]])
  }),
)

it(
  "un compte connecté qui ouvre ou envoie l'entrée retrouve son accueil",
  inRollback(async () => {
    const student = await signInAs("student")
    expect((await page(student)).json).toEqual({ redirect: "/students" })
    expect((await enter(student, { contact: NEW, pin: "1357" })).json).toEqual({ redirect: "/students" })
    expect(await db().selectFrom("users").select("id").where("contact", "=", NEW).execute()).toEqual([])
  }),
)
