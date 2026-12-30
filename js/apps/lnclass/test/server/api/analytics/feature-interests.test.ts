import { inRollback } from "@lnclass/db/testing"
import { Door } from "@lnclass/domain/analytics/entities/door"
import { expect, it } from "vitest"
import type { FeatureInterestInput } from "#contracts/analytics/feature-interests.ts"
import featureInterests from "#server/api/analytics/feature-interests.routes.ts"
import { events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(featureInterests)

const PATH = "/api/analytics/feature-interests"
const LITTERA: FeatureInterestInput = { feature: "littera" }

it(
  "droits : tout rôle connecté",
  inRollback(() =>
    expectRights(`POST ${PATH}`, { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 }, { body: LITTERA }),
  ),
)

it(
  "une porte « Bientôt disponible » s'écrit une fois par compte et ramène à l'accueil du rôle, avec le message",
  inRollback(async () => {
    const student = await signInAs("student")
    const teacher = await signInAs("teacher")
    const flash = { kind: "notice", message: "Bientôt disponible" }
    for (const feature of [...Door.ALL, ...Door.ALL])
      expect((await student.post(PATH, { feature })).json).toEqual({ redirect: "/students", flash })
    expect((await teacher.post(PATH, LITTERA)).json).toEqual({ redirect: "/teachers", flash })

    const written = await events("feature_interest")
    expect(written.map(({ user_id, role, dedup_key, properties }) => [user_id, role, dedup_key, properties])).toEqual([
      ...Door.ALL.map((feature) => [student.user.id, "student", `interest:${student.user.id}:${feature}`, { feature }]),
      [teacher.user.id, "teacher", `interest:${teacher.user.id}:littera`, LITTERA],
    ])
  }),
)

it(
  "une porte libre, forgée ou absente est refusée sans rien écrire",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const body of [{ feature: "Jean 0700000000" }, { feature: { littera: 1 } }, {}])
      expect(await student.post(PATH, body)).toMatchObject({ status: 422, text: "" })
    expect(await events("feature_interest")).toEqual([])
  }),
)
