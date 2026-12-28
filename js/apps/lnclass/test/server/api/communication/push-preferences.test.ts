import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { PUSH_INTENTS } from "#contracts/communication/push-preferences.ts"
import pushPreferences from "#server/api/communication/push-preferences.routes.ts"
import { events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(pushPreferences)

const PATH = "/api/push_preference"
const WEEK_MS = 7 * 86_400_000
const preferences = () => db().selectFrom("push_preferences").selectAll().execute()
const subscriptionIds = async () => (await db().selectFrom("push_subscriptions").select("id").execute()).map(({ id }) => id)

it(
  "réservé à l'élève, pour chaque geste ; un refus n'écrit rien",
  inRollback(async () => {
    const adults = { visitor: 401, teacher: 403, school_admin: 403, team: 403 }
    for (const intent of PUSH_INTENTS) {
      await expectRights(`PATCH ${PATH}`, { ...adults, student: 200 }, { body: { intent } })
      await expectRights(`PUT ${PATH}`, { ...adults, student: 200 }, { body: { intent } })
    }
    const teacher = await signInAs("teacher")
    await teacher.patch(PATH, { intent: "turn_off" })
    expect([await preferences(), await events("push_opted_out")]).toEqual([[], []])
  }),
)

it(
  "« Couper » pose l'interrupteur et ne retire que l'abonnement de cette session",
  inRollback(async () => {
    const student = await signInAs("student")
    const session = await db().selectFrom("sessions").select("id").where("user_id", "=", student.user.id).executeTakeFirstOrThrow()
    const other = await create("sessions", { user_id: student.user.id })
    await create("push_subscriptions", { user_id: student.user.id, session_id: session.id })
    const elsewhere = await create("push_subscriptions", { user_id: student.user.id, session_id: other.id })

    expect((await student.patch(PATH, { intent: "turn_off" })).json).toEqual({ state: "off" })
    expect(await preferences()).toEqual([expect.objectContaining({ user_id: student.user.id, turned_off_at: expect.any(Date) })])
    expect(await subscriptionIds()).toEqual([elsewhere.id])
  }),
)

it(
  "« Réactiver » enlève l'interrupteur",
  inRollback(async () => {
    const student = await signInAs("student")
    await create("push_preferences", { user_id: student.user.id, turned_off_at: new Date() })
    expect((await student.patch(PATH, { intent: "turn_on" })).json).toEqual({ state: "on" })
    expect(await preferences()).toEqual([expect.objectContaining({ turned_off_at: null })])
  }),
)

it(
  "« Plus tard » cache la carte pendant sept jours",
  inRollback(async () => {
    const student = await signInAs("student")
    const before = Date.now()
    expect((await student.patch(PATH, { intent: "postpone" })).json).toEqual({ state: null })
    const until = Number((await preferences())[0]?.invitation_postponed_until)
    expect(until).toBeGreaterThanOrEqual(before + WEEK_MS)
    expect(until).toBeLessThanOrEqual(Date.now() + WEEK_MS)
  }),
)

it(
  "un geste inconnu, forgé ou absent est refusé sans rien écrire",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const body of [{ intent: "explode" }, { intent: ["turn_off"] }, {}]) expect((await student.patch(PATH, body)).status).toBe(422)
    expect(await preferences()).toEqual([])
  }),
)

it(
  "couper écrit push_opted_out, sans motif ; réactiver et reporter n'écrivent rien",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const intent of PUSH_INTENTS) await student.patch(PATH, { intent })
    const written = await db().selectFrom("analytics_events").select(["name", "user_id", "role", "properties"]).execute()
    expect(written).toEqual([{ name: "push_opted_out", user_id: student.user.id, role: "student", properties: {} }])
  }),
)
