import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { SeriesModel } from "#contracts/teams/series.ts"
import series from "#server/api/teams/series.routes.ts"
import { createClassroom, createLevel, createSeries, linkLevelSeries } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(series)

const PATH = "/api/teams/series"
const rows = () => db().selectFrom("series").select(["name", "slug"]).execute()

it(
  "réservé à l'équipe",
  inRollback(async () => {
    await createSeries("D")
    await expectRights(`GET ${PATH}`, teamOnly(200))
    await expectRights(`GET ${PATH}/new`, teamOnly(200))
    await expectRights(`GET ${PATH}/d/edit`, teamOnly(200))
    await expectRights(`POST ${PATH}`, teamOnly(200), { body: { name: "A" } })
    await expectRights(`PATCH ${PATH}/d`, teamOnly(200), { body: { name: "X" } })
    await expectRights(`PUT ${PATH}/d`, teamOnly(200), { body: { name: "X" } })
    await expectRights(`DELETE ${PATH}/d`, teamOnly(200))
    expect(await rows()).toEqual([{ name: "D", slug: "d" }])
  }),
)

it(
  "la liste par nom, puis la matrice du second cycle, sans identifiant interne",
  inRollback(async () => {
    const tle = await createLevel("Tle", 7)
    await createLevel("6ème", 1, "first")
    const d = await createSeries("D")
    await createSeries("A")
    await linkLevelSeries(tle, d)
    await createClassroom({ level_id: tle.id, series_id: d.id })

    const level = { levelSlug: "tle", levelName: "Tle" }
    expect(await modelOf<SeriesModel>(await signInAs("team"), PATH)).toEqual({
      series: [
        { slug: "a", name: "A", levelNames: [], classroomsCount: 0, coursesCount: 0 },
        { slug: "d", name: "D", levelNames: ["Tle"], classroomsCount: 1, coursesCount: 0 },
      ],
      matrix: {
        series: [
          { slug: "a", name: "A" },
          { slug: "d", name: "D" },
        ],
        levels: [
          {
            slug: "tle",
            name: "Tle",
            cells: [
              { ...level, seriesSlug: "a", seriesName: "A", linked: false, used: false },
              { ...level, seriesSlug: "d", seriesName: "D", linked: true, used: true },
            ],
          },
        ],
      },
    })
  }),
)

it(
  "un référentiel vide ; une fiche neuve est vide",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, PATH)).toEqual({ series: [], matrix: { series: [], levels: [] } })
    expect(await modelOf(team, `${PATH}/new`)).toEqual({ values: { name: "" } })
  }),
)

it(
  "crée une série, nettoyée et tracée ; refuse un nom vide ou pris",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await team.post(PATH, { name: " D " })).toMatchObject(said("Série « D » créée."))
    expect(await rows()).toEqual([{ name: "D", slug: "d" }])
    expect((await audits()).map(({ action }) => action)).toEqual(["taxonomy.changed"])

    expect(await team.post(PATH, { name: "" })).toMatchObject(invalid({ name: ["Indiquez le nom de la série."] }))
    expect(await team.post(PATH, { name: "D" })).toMatchObject(invalid({ name: ["Une série porte déjà ce nom."] }))
    expect((await team.post(PATH, {})).status).toBe(400)
    expect(await countOf("series")).toBe(1)
  }),
)

it(
  "modifier : fiche remplie, code gardé, nom vide refusé, inconnue 404",
  inRollback(async () => {
    await createSeries("D")
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/d/edit`)).toEqual({ slug: "d", name: "D", values: { name: "D" } })
    expect(await team.patch(`${PATH}/d`, { name: "Série D" })).toMatchObject(said("Série « Série D » enregistrée."))
    expect(await rows()).toEqual([{ name: "Série D", slug: "d" }])
    expect(await team.patch(`${PATH}/d`, { name: " " })).toMatchObject(invalid({ name: [expect.any(String)] }))
    expect((await team.get(`${PATH}/inconnue/edit`)).status).toBe(404)
    expect((await team.patch(`${PATH}/inconnue`, { name: "X" })).status).toBe(404)
  }),
)

it(
  "supprimer : une série libre part, une série liée reste avec la raison, une inconnue 404",
  inRollback(async () => {
    await createSeries("A")
    await linkLevelSeries(await createLevel("Tle", 7), await createSeries("D"))
    const team = await signInAs("team")
    expect(await team.delete(`${PATH}/a`)).toMatchObject(said("Série « A » supprimée."))
    expect(await team.delete(`${PATH}/d`)).toMatchObject(
      refusedWith("La série « D » est liée à un niveau, ou portée par une classe ou une fiche de cours : elle ne peut pas être supprimée."),
    )
    expect((await team.delete(`${PATH}/inconnue`)).status).toBe(404)
    expect(await rows()).toEqual([{ name: "D", slug: "d" }])
  }),
)
