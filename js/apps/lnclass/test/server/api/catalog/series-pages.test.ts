import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { SeriesPageModel } from "#contracts/catalog/series-pages.ts"
import seriesPages from "#server/api/catalog/series-pages.routes.ts"
import { createEssential } from "../../../catalog/queries/support.ts"
import { expectRights, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { publicCatalog } from "./public-support.ts"

withDatabase()
testApp(seriesPages)
const read = (level: string, series: string) => visitor().get<SeriesPageModel>(`/api/niveaux/${level}/${series}`)
const names = ({ groups }: SeriesPageModel) => groups.flatMap(({ cards }) => cards.map(({ name }) => name))

it("CC-14 : les cours de la série et les cours communs, jamais ceux d'une autre série", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    await course("tle", "mathematiques", { name: "Suites", series: series("d") })
    await course("tle", "physique-chimie", { name: "Mécanique", series: series("c") })
    await course("tle", "philosophie", { name: "Philosophie morale" })
    const { json } = await read("tle", "d")
    expect(json).toMatchObject({
      canonical: "https://lnclass.com/niveaux/tle/d",
      level: { slug: "tle", name: "Tle" },
      series: { slug: "d", name: "D" },
      totalCount: 2,
      common: true,
    })
    expect(names(json)).toEqual(["Suites", "Philosophie morale"])
  })())

it("sans cours commun, le modèle le dit", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    await course("tle", "mathematiques", { series: series("d") })
    expect((await read("tle", "d")).json).toMatchObject({ common: false, totalCount: 1 })
  })())

it("CC-15 : une série non rattachée au niveau, un niveau ou une série inconnus sont introuvables", () =>
  inRollback(async () => {
    await (await publicCatalog()).course("6eme", "mathematiques")
    for (const [level, series] of [
      ["6eme", "d"],
      ["tle", "inconnue"],
      ["inconnu", "d"],
      ["tle", "a"],
    ] as const)
      expect((await read(level, series)).status, `${level}/${series}`).toBe(404)
  })())

it("CC-16 : les autres séries qui ont un cours", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    for (const slug of ["d", "c"]) await course("tle", "mathematiques", { series: series(slug) })
    expect((await read("tle", "d")).json.siblings).toEqual([{ slug: "c", name: "C" }])
  })())

it("CC-17 : six cartes par matière, le compte garde le total", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    for (let index = 0; index < 8; index++) await course("tle", "mathematiques", { name: `Cours ${index}`, series: series("d") })
    const [group] = (await read("tle", "d")).json.groups
    expect([group?.count, group?.cards.length]).toEqual([8, 6])
  })())

it("CC-18 : une série sans cours, ni propre ni commun, se lit vide", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    await course("tle", "mathematiques", { series: series("d") })
    expect(await read("tle", "a1")).toMatchObject({ status: 200, json: { groups: [], totalCount: 0 } })
  })())

it("CC-06, CC-07 : ni brouillon, ni archivé, ni contenu", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    const suites = await course("tle", "mathematiques", { name: "Suites", series: series("d") })
    await createEssential(suites, { name: "Fiche des suites" })
    await course("tle", "mathematiques", { name: "Intégrales", series: series("d"), status: "draft" })
    await course("tle", "mathematiques", { name: "Limites", status: "archived" })
    const { json, text } = await read("tle", "d")
    expect(names(json)).toEqual(["Suites"])
    expect(json.groups[0]?.count).toBe(1)
    expect(text).not.toMatch(/Intégrales|Limites|Fiche des suites/)
  })())

it("CC-08, CC-20 : la même page pour tous, sans cache partagé", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    await course("tle", "mathematiques", { series: series("d") })
    await expectRights("GET /api/niveaux/tle/d", { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 })
    expect((await read("tle", "d")).headers.get("Cache-Control")).not.toMatch(/public/)
  })())
