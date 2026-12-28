import { randomUUID } from "node:crypto"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import browserEvents from "#server/api/analytics/browser-events.routes.ts"
import { type Client, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(browserEvents)

const PATH = "/api/analytics/browser-events"
const ANDROID = "Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1"

const send = async (client: Client, body: object, headers: Record<string, string> = {}) =>
  (await client.post(PATH, body, { headers })).status
const countEvents = async () => (await db().selectFrom("analytics_events").select("id").execute()).length
const delivery = (userId: number) =>
  create("push_deliveries", { user_id: userId, motive: "result", object_key: "result:abc", status: "delivered" })

function known(): { client: Client; id: string } {
  const client = visitor()
  const id = randomUUID()
  client.sign("lnc_origin", { v: id, s: "direct", c: null, t: "2026-12-01" })
  return { client, id }
}

it(
  "l'installation d'un visiteur s'écrit sans compte, avec la plateforme, une fois par visiteur",
  inRollback(async () => {
    const { client, id } = known()
    for (const _ of [1, 2]) expect(await send(client, { name: "pwa_installed" }, { "User-Agent": ANDROID })).toBe(204)
    expect(await events("pwa_installed")).toEqual([
      expect.objectContaining({ user_id: null, visitor_id: id, dedup_key: `install:v:${id}`, properties: { platform: "android" } }),
    ])
  }),
)

it(
  "un iPhone et un ordinateur se reconnaissent",
  inRollback(async () => {
    await send(known().client, { name: "pwa_installed" }, { "User-Agent": IPHONE })
    await send(known().client, { name: "pwa_installed" }, { "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0" })
    expect((await events("pwa_installed")).map(({ properties }) => properties)).toEqual([{ platform: "ios" }, { platform: "other" }])
  }),
)

it(
  "sans cookie d'origine lisible, l'installation anonyme n'écrit rien",
  inRollback(async () => {
    const forged = visitor()
    forged.cookies.set("lnc_origin", "falsifie")
    for (const client of [visitor(), forged]) expect(await send(client, { name: "pwa_installed" })).toBe(204)
    expect(await events("pwa_installed")).toEqual([])
  }),
)

it(
  "l'installation d'un élève connecté s'écrit sur son compte, une seule fois",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const _ of [1, 2]) expect(await send(student, { name: "pwa_installed" })).toBe(204)
    expect(await events("pwa_installed")).toEqual([expect.objectContaining({ user_id: student.user.id, role: "student" })])
  }),
)

it(
  "le clic sur la notification écrit un seul push_opened, sans aucun champ libre",
  inRollback(async () => {
    const student = await signInAs("student")
    await delivery(student.user.id)
    const forged = { properties: { phone: "0102030405" }, motive: "inactive", user_id: 999 }
    for (const extra of [{}, forged]) expect(await send(student, { name: "push_opened", delivery: "result:abc", ...extra })).toBe(204)
    expect(await events("push_opened")).toEqual([expect.objectContaining({ user_id: student.user.id, properties: { motive: "result" } })])
  }),
)

it(
  "un envoi d'autrui, inconnu, absent, forgé ou sans session n'écrit rien",
  inRollback(async () => {
    await delivery((await create("users", { role: "student" })).id)
    const student = await signInAs("student")
    for (const ref of ["result:abc", "result:inconnu", undefined, ["result:abc"]])
      expect(await send(student, { name: "push_opened", delivery: ref })).toBe(204)
    expect(await send(visitor(), { name: "push_opened", delivery: "result:abc" })).toBe(204)
    expect(await events("push_opened")).toEqual([])
  }),
)

it(
  "la copie du lien et le QR de la classe par un enseignant, une fois par jour ; jamais le lien de l'établissement",
  inRollback(async () => {
    const teacher = await signInAs("teacher")
    const shares = [
      { kind: "classroom" },
      { kind: "classroom" },
      { kind: "classroom", channel: "qr" },
      { kind: "school", channel: "qr" },
      { kind: "classroom", channel: "whatsapp" },
    ]
    for (const share of shares) expect(await send(teacher, { name: "class_link_shared", ...share })).toBe(204)
    const written = await events("class_link_shared")
    expect(written.map(({ user_id, properties }) => [user_id, properties])).toEqual([
      [teacher.user.id, { kind: "classroom", channel: "copy" }],
      [teacher.user.id, { kind: "classroom", channel: "qr" }],
    ])
  }),
)

it(
  "class_link_shared d'un visiteur ou d'un élève n'écrit rien",
  inRollback(async () => {
    for (const client of [visitor(), await signInAs("student")])
      expect(await send(client, { name: "class_link_shared", kind: "classroom", channel: "qr" })).toBe(204)
    expect(await events("class_link_shared")).toEqual([])
  }),
)

it(
  "un nom non autorisé, vide, forgé ou absent reçoit 422 et n'écrit rien",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const name of ["exercise_completed", "card_activated", "active_day", "", "n'importe quoi", ["pwa_installed"], undefined])
      expect(await send(student, { name }), String(name)).toBe(422)
    expect(await countEvents()).toBe(0)
  }),
)

it(
  "une requête d'un autre site est refusée et n'écrit rien",
  inRollback(async () => {
    expect(await send(known().client, { name: "pwa_installed" }, { "Sec-Fetch-Site": "cross-site" })).toBe(422)
    expect(await countEvents()).toBe(0)
  }),
)

it(
  "au-delà de 30 appels par minute, 429",
  inRollback(async () => {
    const client = visitor()
    for (let call = 1; call <= 30; call += 1) expect(await send(client, { name: "pwa_installed" })).toBe(204)
    expect(await send(client, { name: "pwa_installed" })).toBe(429)
  }),
)
