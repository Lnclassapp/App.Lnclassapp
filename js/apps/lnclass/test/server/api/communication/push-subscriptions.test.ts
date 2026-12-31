import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it } from "vitest"
import { pushInvitation } from "#server/api/communication/push-invitation.ts"
import pushSubscriptions from "#server/api/communication/push-subscriptions.routes.ts"
import { configure } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { config, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

const invitationProbe = (router: Router): void => {
  router.get("/api/test/invitation/:score", signedIn(), async (c) =>
    c.json({ invitation: await pushInvitation(c, c.var.actor, Number(c.req.param("score"))) }),
  )
}

withDatabase()
testApp([pushSubscriptions, invitationProbe])
afterEach(() => configure(null))

const PATH = "/api/push_subscriptions"
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123"
const DAY_MS = 86_400_000
const body = (extra: object = {}) => ({ endpoint: ENDPOINT, keys: { p256dh: "BPkey", auth: "authkey" }, ...extra })
const subscriptions = () =>
  db().selectFrom("push_subscriptions").select(["id", "user_id", "session_id", "endpoint"]).orderBy("id").execute()

it(
  "réservé à l'élève et à l'enseignant ; un refus n'enregistre rien",
  inRollback(async () => {
    await expectRights(`POST ${PATH}`, { visitor: 401, student: 201, teacher: 201, school_admin: 403, team: 403 }, { body: body() })
    await db().deleteFrom("push_subscriptions").execute()
    for (const role of ["school_admin", "team"] as const) await (await signInAs(role)).post(PATH, body())
    expect(await subscriptions()).toEqual([])
    const teacher = await signInAs("teacher")
    await teacher.post(PATH, body())
    expect(await subscriptions()).toMatchObject([{ user_id: teacher.user.id, endpoint: ENDPOINT }])
  }),
)

it(
  "l'abonnement va à la session courante, jamais au compte envoyé ; la réponse ne donne aucun identifiant",
  inRollback(async () => {
    const other = await create("users", { role: "student" })
    const student = await signInAs("student")
    const session = await db().selectFrom("sessions").select("id").where("user_id", "=", student.user.id).executeTakeFirstOrThrow()
    expect(await student.post(PATH, body({ user_id: other.id, session_id: 0 }))).toMatchObject({ status: 201, text: "" })
    expect(await subscriptions()).toEqual([
      expect.objectContaining({ user_id: student.user.id, session_id: session.id, endpoint: ENDPOINT }),
    ])
  }),
)

it(
  "une adresse déjà connue passe au second élève",
  inRollback(async () => {
    await create("push_subscriptions", { user_id: (await create("users", { role: "student" })).id, endpoint: ENDPOINT })
    const second = await signInAs("student")
    expect((await second.post(PATH, body())).status).toBe(201)
    expect((await subscriptions()).map(({ user_id }) => user_id)).toEqual([second.user.id])
  }),
)

it(
  "le sixième abonnement d'un élève chasse le plus ancien",
  inRollback(async () => {
    const student = await signInAs("student")
    const aged = (days: number) =>
      create("push_subscriptions", { user_id: student.user.id, updated_at: new Date(Date.now() - days * DAY_MS) })
    const oldest = await aged(5)
    for (const _ of [1, 2, 3, 4]) await aged(1)
    expect((await student.post(PATH, body())).status).toBe(201)
    const kept = (await subscriptions()).map(({ id }) => id)
    expect(kept).toHaveLength(5)
    expect(kept).not.toContain(oldest.id)
  }),
)

it.each([
  ["hors des services de push", { endpoint: "https://metadata.google.internal/x" }, { endpoint: ["invalid"] }],
  ["non chiffrée", { endpoint: "http://127.0.0.1/x" }, { endpoint: ["invalid"] }],
  ["en liste", { endpoint: [ENDPOINT] }, { endpoint: ["invalid"] }],
  ["sans clés", { keys: undefined }, { p256dh: ["invalid"], auth: ["invalid"] }],
  ["aux clés forgées", { keys: "oops" }, { p256dh: ["invalid"], auth: ["invalid"] }],
])("une adresse %s est refusée", (_, extra, errors) =>
  inRollback(async () => {
    expect(await (await signInAs("student")).post(PATH, body(extra))).toMatchObject({ status: 422, json: { errors } })
    expect(await subscriptions()).toEqual([])
  })(),
)

it(
  "à la onzième requête de la minute, 429",
  inRollback(async () => {
    const student = await signInAs("student")
    for (let call = 1; call <= 10; call += 1) expect((await student.post(PATH, body())).status).toBe(201)
    expect((await student.post(PATH, body())).status).toBe(429)
  }),
)

const SHELL = { "User-Agent": "Mozilla/5.0 (Linux; Android 13) Hotwire Native Android LnclassStudentAndroid/1.0" }
const withKey = (publicKey: string | null) => configure({ ...config(), push: { ...config().push, publicKey } })

it(
  "la carte d'invitation : à l'élève, à partir de 50 %, hors de la coque Android, avec une clé VAPID, sans abonnement",
  inRollback(async () => {
    withKey("BPublic")
    const [student, teacher] = [await signInAs("student"), await signInAs("teacher")]
    const shown = async (client: typeof student, score = 80, headers = {}) =>
      (await client.get<{ invitation: unknown }>(`/api/test/invitation/${score}`, { headers })).json.invitation

    expect(await shown(student)).toEqual({ vapidKey: "BPublic" })
    expect(await shown(student, 20)).toBeNull()
    expect(await shown(student, 80, SHELL)).toBeNull()
    expect(await shown(teacher)).toBeNull()
    withKey(null)
    expect(await shown(student)).toBeNull()
    withKey("BPublic")
    await create("push_subscriptions", { user_id: student.user.id })
    expect(await shown(student)).toBeNull()
  }),
)
