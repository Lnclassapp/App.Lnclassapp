import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import contents from "#server/api/teams/cockpit/contents.routes.ts"
import features from "#server/api/teams/cockpit/features.routes.ts"
import funnels from "#server/api/teams/cockpit/funnels.routes.ts"
import retentions from "#server/api/teams/cockpit/retentions.routes.ts"
import schoolHealths from "#server/api/teams/cockpit/school-healths.routes.ts"
import { expectRights, testApp, withDatabase } from "../../../../support/index.ts"
import { MONDAY, onCockpitDay, read } from "./support.ts"

withDatabase()
onCockpitDay()
testApp([contents, features, funnels, retentions, schoolHealths])

const ROOT = "/api/teams/dashboard"
const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const frame = (query = "") => read<CockpitFrameModel>(`${ROOT}/retention${query}`)

describe.each(["retention", "funnel", "school_health", "features", "contents"])("%s", (tab) => {
  check("l'équipe seule : 404 pour les autres comptes, la connexion pour un visiteur", () =>
    expectRights(`GET ${ROOT}/${tab}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }),
  )
  check("la dernière semaine close par défaut, celle de l'adresse sinon", async () => {
    expect(await read(`${ROOT}/${tab}`)).toMatchObject({ week: MONDAY, askedWeek: null, rolledUpAt: null })
    expect(await read(`${ROOT}/${tab}?week=2026-11-16`)).toMatchObject({ week: "2026-11-16", askedWeek: "2026-11-16" })
  })
})

check("les 12 dernières semaines closes, de la plus ancienne à la plus récente", async () => {
  const { weeks } = await frame()
  expect(weeks).toHaveLength(12)
  expect([weeks[0]?.monday, weeks.at(-1)?.monday]).toEqual(["2026-09-14", MONDAY])
})

check("une semaine inconnue, mal écrite, non close, trop ancienne ou en tableau vaut la dernière close", async () => {
  for (const query of ["?week=nonsense", "?week=2026-12-07", "?week=2019-01-07", "?week=2026-11-18", "?week[]=2026-11-16"])
    expect((await frame(query)).week, query).toBe(MONDAY)
})

check("une semaine de vacances est marquée", async () => {
  await create("school_holidays", { starts_on: MONDAY, ends_on: "2026-12-06", label: "Fictives" })
  expect((await frame()).weeks.filter(({ isHoliday }) => isHoliday)).toEqual([{ monday: MONDAY, isHoliday: true }])
})

check("l'heure des chiffres : la fin du dernier jour cumulé", async () => {
  await create("analytics_daily_counts", { day: "2026-12-08", name: "active_day" })
  expect((await frame()).rolledUpAt).toBe("2026-12-09T00:00:00.000Z")
})
