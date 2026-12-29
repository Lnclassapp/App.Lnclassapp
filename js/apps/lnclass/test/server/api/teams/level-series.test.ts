import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import levelSeries from "#server/api/teams/level-series.routes.ts"
import { createClassroom, createCourse, createLevel, createSeries, linkLevelSeries } from "../../../catalog/queries/support.ts"
import { expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(levelSeries)

type Row = Awaited<ReturnType<typeof createLevel>>
const PATH = "/api/teams/levels/tle/series"

const scenario = (run: (given: { team: SignedInClient; tle: Row; d: { id: number } }) => Promise<void>) =>
  inRollback(async () => {
    const [tle, d] = [await createLevel("Tle", 7), await createSeries("D")]
    await run({ team: await signInAs("team"), tle, d })
  })

it(
  "réservé à l'équipe",
  scenario(async ({ tle, d }) => {
    await expectRights(`POST ${PATH}`, teamOnly(200), { body: { series_slug: "d" } })
    expect(await countOf("level_series")).toBe(0)
    await linkLevelSeries(tle, d)
    await expectRights(`DELETE ${PATH}/d`, teamOnly(200))
    expect(await countOf("level_series")).toBe(1)
  }),
)

it(
  "cocher lie le couple, avec son plan de classes par défaut et ses traces ; déjà lié : refusé",
  scenario(async ({ team, tle, d }) => {
    expect(await team.post(PATH, { series_slug: "d" })).toMatchObject(said("Tle × D : série ouverte au niveau."))
    expect(await db().selectFrom("level_series").select(["level_id", "series_id"]).execute()).toEqual([
      { level_id: tle.id, series_id: d.id },
    ])
    expect((await audits()).map(({ action }) => action)).toEqual(["classroom_plan.changed", "classroom_plan.changed", "taxonomy.changed"])
    const plan = await db().selectFrom("classroom_plan_entries").select(["school_type", "count"]).orderBy("school_type").execute()
    expect(plan).toEqual([
      { school_type: "private", count: 3 },
      { school_type: "public", count: 6 },
    ])
    expect(await team.post(PATH, { series_slug: "d" })).toMatchObject(refusedWith("Tle × D : ce couple existe déjà."))
  }),
)

it(
  "une liste d'une série se lit comme cette série ; une autre forme n'est trouvée nulle part",
  scenario(async ({ team }) => {
    expect(await team.post(PATH, { series_slug: ["d"] })).toMatchObject(said("Tle × D : série ouverte au niveau."))
    for (const slug of [[], { a: "d" }]) expect((await team.post(PATH, { series_slug: slug })).status).toBe(404)
  }),
)

it(
  "plusieurs séries envoyées : une seule est reliée, la première par nom de celles qui existent",
  scenario(async ({ team }) => {
    await createSeries("A")
    expect(await team.post(PATH, { series_slug: ["inconnue", "d"] })).toMatchObject(said("Tle × D : série ouverte au niveau."))
    expect(await team.post(PATH, { series_slug: ["d", "a"] })).toMatchObject(said("Tle × A : série ouverte au niveau."))
    expect(await countOf("level_series")).toBe(2)
    expect((await team.post(PATH, { series_slug: ["inconnue", "absente"] })).status).toBe(404)
  }),
)

it(
  "décocher un couple libre le défait",
  scenario(async ({ team, tle, d }) => {
    await linkLevelSeries(tle, d)
    expect(await team.delete(`${PATH}/d`)).toMatchObject(said("Tle × D : série retirée du niveau."))
    expect(await countOf("level_series")).toBe(0)
  }),
)

it.each([
  ["une fiche de cours", async (tle: Row, d: { id: number }) => void (await createCourse({ level: tle, series: d }))],
  ["une classe", async (tle: Row, d: { id: number }) => void (await createClassroom({ level_id: tle.id, series_id: d.id }))],
])("décocher un couple porté par %s est refusé, avec la raison", (_, use) =>
  scenario(async ({ team, tle, d }) => {
    await linkLevelSeries(tle, d)
    await use(tle, d)
    expect(await team.delete(`${PATH}/d`)).toMatchObject(
      refusedWith("Tle × D est utilisé par une classe ou une fiche de cours : le couple ne peut pas être retiré."),
    )
    expect(await countOf("level_series")).toBe(1)
  })(),
)

it(
  "aucune série au premier cycle, même par une requête forgée",
  scenario(async ({ team }) => {
    await createLevel("6ème", 1, "first")
    expect(await team.post("/api/teams/levels/6eme/series", { series_slug: "d" })).toMatchObject(
      refusedWith("6ème est un niveau du premier cycle : aucune série ne s'y ouvre."),
    )
    expect(await countOf("level_series")).toBe(0)
  }),
)

it(
  "niveau ou série inconnus, ou série absente : 404",
  scenario(async ({ team }) => {
    const replies = [
      await team.post("/api/teams/levels/inconnu/series", { series_slug: "d" }),
      await team.post(PATH, {}),
      await team.delete(`${PATH}/inconnue`),
    ]
    expect(replies.map(({ status }) => status)).toEqual([404, 404, 404])
  }),
)
