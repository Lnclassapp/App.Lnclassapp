import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { LevelPageModel, LevelPagesModel } from "#contracts/catalog/level-pages.ts"
import levelPages from "#server/api/catalog/level-pages.routes.ts"
import { createEssential } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { publicCatalog } from "./public-support.ts"

withDatabase()
testApp(levelPages)
const levels = () => visitor().get<LevelPagesModel>("/api/niveaux")
const level = (slug: string) => visitor().get<LevelPageModel>(`/api/niveaux/${slug}`)

describe("GET /niveaux", () => {
  it("CC-01 : les niveaux qui ont un cours publié, avec leur cycle, leur compte et leurs séries", () =>
    inRollback(async () => {
      const { course } = await publicCatalog()
      await course("6eme", "mathematiques")
      await course("3eme", "svt")
      await course("3eme", "francais")
      await course("tle", "philosophie")
      await course("5eme", "mathematiques", { status: "draft" })
      const { status, json } = await levels()
      expect(status).toBe(200)
      expect(json).toEqual({
        canonical: "https://lnclass.com/niveaux",
        levels: [
          { slug: "6eme", name: "6ème", cycle: "first", count: 1, series: [] },
          { slug: "3eme", name: "3ème", cycle: "first", count: 2, series: [] },
          { slug: "tle", name: "Tle", cycle: "second", count: 1, series: ["A1", "A2", "C", "D"] },
        ],
      })
    })())

  it("CC-02 : aucun niveau sans cours publié", () =>
    inRollback(async () => {
      await (await publicCatalog()).course("tle", "mathematiques", { status: "draft" })
      expect((await levels()).json.levels).toEqual([])
    })())
})

describe("GET /niveaux/:slug", () => {
  it("CC-03 : les cours par matière, dans l'ordre du programme, avec leur compte", () =>
    inRollback(async () => {
      const { course } = await publicCatalog()
      await course("tle", "svt", { name: "Génétique" })
      await course("tle", "philosophie", { name: "La conscience" })
      for (const index of [0, 1]) await course("tle", "mathematiques", { name: `Suites ${index}` })
      const { json } = await level("tle")
      expect(json).toMatchObject({ canonical: "https://lnclass.com/niveaux/tle", slug: "tle", name: "Tle", totalCount: 4 })
      expect(json.groups.map(({ material, count }) => [material.slug, material.name, count])).toEqual([
        ["mathematiques", "Mathématiques", 2],
        ["svt", "SVT", 1],
        ["philosophie", "Philosophie", 1],
      ])
    })())

  it("CC-04 : six cartes par matière, le compte garde le total", () =>
    inRollback(async () => {
      const { course } = await publicCatalog()
      for (let index = 0; index < 9; index++) await course("tle", "mathematiques", { name: `Cours ${index}` })
      const [group] = (await level("tle")).json.groups
      expect([group?.count, group?.cards.length]).toEqual([9, 6])
    })())

  it("CC-05 : une série seulement si elle a un cours publié", () =>
    inRollback(async () => {
      const { course, series } = await publicCatalog()
      await course("tle", "mathematiques", { series: series("d") })
      await course("tle", "physique-chimie", { series: series("c"), status: "draft" })
      expect((await level("tle")).json.series).toEqual([{ slug: "d", name: "D" }])
    })())

  it("CC-06, CC-07 : ni brouillon, ni archivé, ni statut, ni adresse, ni contenu d'un cours", () =>
    inRollback(async () => {
      const { course } = await publicCatalog()
      const suites = await course("tle", "mathematiques", { name: "Suites", subtitle: "Arithmétiques et géométriques" })
      await createEssential(suites, { name: "Fiche des suites" })
      await course("tle", "mathematiques", { name: "Intégrales", subtitle: "Brouillon secret", status: "draft" })
      await course("tle", "mathematiques", { name: "Limites", subtitle: "Cours retiré", status: "archived" })
      await course("1ere", "mathematiques", { name: "Dérivées", status: "draft" })
      const [list, page] = [await levels(), await level("tle")]
      expect(list.json.levels.map(({ slug, count }) => [slug, count])).toEqual([["tle", 1]])
      expect(page.json.groups[0]?.cards).toEqual([{ name: "Suites", subtitle: "Arithmétiques et géométriques" }])
      expect(page.json.totalCount).toBe(1)
      expect(list.text + page.text).not.toMatch(/1ère|Intégrales|Limites|Brouillon secret|Cours retiré|Fiche des suites|published|draft/)
    })())

  it("CC-08 : la même page pour tous, sans redirection, l'enseignant sans école compris", () =>
    inRollback(async () => {
      await (await publicCatalog()).course("tle", "mathematiques")
      const everyone = { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 }
      await expectRights("GET /api/niveaux", everyone)
      await expectRights("GET /api/niveaux/tle", everyone)
      expect((await (await signInAs("teacher", {}, { schoolId: null })).get("/api/niveaux/tle")).status).toBe(200)
    })())

  it("CC-20 : pas de cache partagé, et un cours retiré disparaît à la visite suivante", () =>
    inRollback(async () => {
      const { course, unpublish } = await publicCatalog()
      const suites = await course("tle", "mathematiques", { name: "Suites" })
      for (const reply of [await levels(), await level("tle")]) expect(reply.headers.get("Cache-Control")).not.toMatch(/public/)
      await unpublish(suites)
      expect((await level("tle")).json).toMatchObject({ groups: [], totalCount: 0 })
    })())

  it.each(["inconnu", "tle%5B%5D"])("CC-12 : « %s » est introuvable", (slug) =>
    inRollback(async () => {
      await (await publicCatalog()).course("tle", "mathematiques")
      expect((await level(slug)).status).toBe(404)
    })(),
  )

  it("l'adresse canonique ne suit jamais l'hôte de la requête", () =>
    inRollback(async () => {
      await publicCatalog()
      const { json } = await visitor().get<LevelPageModel>("/api/niveaux/tle", { headers: { Host: "example.org" } })
      expect(json.canonical).toBe("https://lnclass.com/niveaux/tle")
    })())
})
