import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import presences from "#server/api/analytics/presences.routes.ts"
import { events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(presences)

const PATH = "/api/analytics/presence"
const beats = () => db().selectFrom("analytics_daily_presences").select(["user_id", "day", "seconds"]).execute()
const today = () => new Date().toISOString().slice(0, 10)

it(
  "droits : tout compte connecté, même l'équipe ; un visiteur reçoit 401",
  inRollback(async () => {
    await expectRights(`POST ${PATH}`, { visitor: 401, student: 204, teacher: 204, school_admin: 204, team: 204 })
    expect(await beats()).toEqual([])
  }),
)

it(
  "un visiteur est refusé sans adresse, et l'équipe n'écrit rien",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await team.post(PATH)).toMatchObject({ status: 204, text: "" })
    team.cookies.clear()
    expect(await team.post(PATH)).toMatchObject({ status: 401, text: "" })
    expect(await beats()).toEqual([])
  }),
)

it(
  "un élève ajoute 60 s à sa ligne du jour ; un second battement avant 50 s n'ajoute rien ; le corps est ignoré",
  inRollback(async () => {
    const student = await signInAs("student")
    const forged = { user_id: 999, seconds: 9999, day: "2020-01-01", url: "https://lnclass.test/lecons/12?token=abc", path: "/classe" }
    for (const body of [forged, undefined]) expect((await student.post(PATH, body)).status).toBe(204)
    expect(await beats()).toEqual([{ user_id: student.user.id, day: today(), seconds: 60 }])
    expect(await db().selectFrom("analytics_events").select("name").execute()).toEqual([])
    expect(await events("active_day")).toEqual([])
  }),
)

it(
  "au quatrième appel de la minute, 429",
  inRollback(async () => {
    const student = await signInAs("student")
    const statuses = []
    for (const _ of [1, 2, 3, 4]) statuses.push((await student.post(PATH)).status)
    expect(statuses).toEqual([204, 204, 204, 429])
  }),
)

it.each([
  ["d'un autre site", { "Sec-Fetch-Site": "cross-site" }],
  ["d'une autre origine", { Origin: "https://ailleurs.test" }],
])("un battement venu %s est refusé", (_, headers) =>
  inRollback(async () => {
    expect((await (await signInAs("student")).post(PATH, undefined, { headers })).status).toBe(422)
    expect(await beats()).toEqual([])
  })(),
)
