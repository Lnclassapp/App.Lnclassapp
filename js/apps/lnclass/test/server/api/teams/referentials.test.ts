import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import referentials from "#server/api/teams/referentials.routes.ts"
import {
  createLevel,
  createMaterial,
  createSeries,
  linkLevelSeries,
  seedClassroomPlan,
  seedReferential,
} from "../../../catalog/queries/support.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(referentials)

const PATH = "/api/teams/referential"
const read = async () => (await (await signInAs("team")).get<ReferentialModel>(PATH)).json
const EMPTY = { drenasCount: 0, levels: [], seriesCount: 0, materialsCount: 0, classroomPlanTotal: 0, illustrationsCount: 8, holidays: [] }

it(
  "RE-04 : réservé à l'équipe ; sans second facteur vérifié, renvoi au second facteur",
  inRollback(async () => {
    await expectRights(`GET ${PATH}`, teamOnly(200))
    const member = await create("users", { role: "team", team_role: "admin" })
    const reply = await (await clientFor(member, { isVerified: false })).get(PATH)
    expect(reply).toMatchObject({ status: 401, json: { redirect: expect.stringMatching(/^\/identity\/second-factor/) } })
  }),
)

it(
  "RE-03 : les nombres suivent la base, chaque niveau avec ses séries, dans l'ordre des positions",
  inRollback(async () => {
    expect(await read()).toMatchObject(EMPTY)
    await create("drenas")
    const tle = await createLevel("Tle", 7)
    await createLevel("6ème", 1)
    await linkLevelSeries(tle, await createSeries("D"))
    await createSeries("A1")
    for (let index = 0; index < 3; index++) await createMaterial()
    expect(await read()).toMatchObject({
      ...EMPTY,
      drenasCount: 1,
      levels: [
        { slug: "6eme", name: "6ème", seriesNames: [] },
        { slug: "tle", name: "Tle", seriesNames: ["D"] },
      ],
      seriesCount: 2,
      materialsCount: 3,
    })
  }),
)

it(
  "BC-10 : le total des classes d'un lycée public au plan des classes",
  inRollback(async () => {
    await seedReferential()
    await seedClassroomPlan()
    expect((await read()).classroomPlanTotal).toBe(77)
  }),
)

it(
  "AV-08 : 8 illustrations de base, plus celles de l'équipe ; une retirée ne compte pas",
  inRollback(async () => {
    const { id } = await create("users", { role: "team", team_role: "admin" })
    await create("announcement_illustrations", { name: "Bus scolaire", created_by_id: id, retired_at: null })
    await create("announcement_illustrations", { name: "Cantine", created_by_id: id, retired_at: new Date() })
    expect((await read()).illustrationsCount).toBe(9)
  }),
)

it(
  "les vacances scolaires, de la plus récente à la plus ancienne",
  inRollback(async () => {
    const toussaint = await create("school_holidays", { starts_on: "2026-10-19", ends_on: "2026-11-01", label: "Toussaint" })
    const noel = await create("school_holidays", { starts_on: "2026-12-21", ends_on: "2027-01-03", label: "Noël 2026" })
    expect((await read()).holidays).toEqual([
      { publicId: noel.public_id, label: "Noël 2026", startsOn: "2026-12-21", endsOn: "2027-01-03" },
      { publicId: toussaint.public_id, label: "Toussaint", startsOn: "2026-10-19", endsOn: "2026-11-01" },
    ])
  }),
)
