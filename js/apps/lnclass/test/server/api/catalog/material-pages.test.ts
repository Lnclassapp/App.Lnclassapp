import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { MaterialPageModel } from "#contracts/catalog/material-pages.ts"
import materialPages from "#server/api/catalog/material-pages.routes.ts"
import { createEssential } from "../../../catalog/queries/support.ts"
import { expectRights, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { publicCatalog } from "./public-support.ts"

withDatabase()
testApp(materialPages)
const read = (path: string) => visitor().get<MaterialPageModel>(`/api/matieres/${path}`)
const names = ({ groups }: MaterialPageModel) => groups.flatMap(({ cards }) => cards.map(({ name }) => name))
const sizes = ({ groups }: MaterialPageModel) => groups.map(({ level, count, cards }) => [level.slug, count, cards.length])

it("CC-09 : les cours par niveau, dans l'ordre des niveaux, et les pastilles", () =>
  inRollback(async () => {
    const { course } = await publicCatalog()
    for (const level of ["tle", "3eme", "4eme", "4eme"]) await course(level, "physique-chimie")
    const { json } = await read("physique-chimie")
    expect(json).toMatchObject({
      canonical: "https://lnclass.com/matieres/physique-chimie",
      material: { slug: "physique-chimie", name: "Physique-Chimie" },
      levels: [
        { slug: "4eme", name: "4ème", count: 2 },
        { slug: "3eme", name: "3ème", count: 1 },
        { slug: "tle", name: "Tle", count: 1 },
      ],
      selectedLevel: null,
      selectedSeries: null,
      totalCount: 4,
      page: 1,
      pages: 1,
    })
    expect(sizes(json)).toEqual([
      ["4eme", 2, 2],
      ["3eme", 1, 1],
      ["tle", 1, 1],
    ])
  })())

it("CC-10 : ?niveau= ne garde que ce niveau", () =>
  inRollback(async () => {
    const { course } = await publicCatalog()
    await course("tle", "physique-chimie", { name: "Mécanique" })
    await course("3eme", "physique-chimie", { name: "Électricité" })
    const { json } = await read("physique-chimie?niveau=3eme")
    expect(json).toMatchObject({
      canonical: "https://lnclass.com/matieres/physique-chimie?niveau=3eme",
      selectedLevel: { slug: "3eme", name: "3ème" },
    })
    expect(names(json)).toEqual(["Électricité"])
  })())

it("CC-17 : ?niveau=&serie= garde la série et les cours communs", () =>
  inRollback(async () => {
    const { course, series } = await publicCatalog()
    await course("tle", "mathematiques", { name: "Suites", series: series("d") })
    await course("tle", "mathematiques", { name: "Matrices", series: series("c") })
    await course("tle", "mathematiques", { name: "Logique" })
    const { json } = await read("mathematiques?niveau=tle&serie=d")
    expect(json).toMatchObject({
      canonical: "https://lnclass.com/matieres/mathematiques?niveau=tle&serie=d",
      selectedSeries: { slug: "d", name: "D" },
      levels: [{ slug: "tle", count: 3 }],
      totalCount: 2,
    })
    expect(names(json)).toEqual(["Logique", "Suites"])
  })())

it("CC-06, CC-07 : ni brouillon, ni archivé, ni contenu, et leur niveau est introuvable", () =>
  inRollback(async () => {
    const { course } = await publicCatalog()
    const suites = await course("tle", "mathematiques", { name: "Suites" })
    await createEssential(suites, { name: "Fiche des suites" })
    await course("tle", "mathematiques", { name: "Intégrales", status: "draft" })
    await course("tle", "mathematiques", { name: "Limites", status: "archived" })
    await course("1ere", "mathematiques", { name: "Dérivées", status: "draft" })
    const { json, text } = await read("mathematiques")
    expect(names(json)).toEqual(["Suites"])
    expect(json.levels).toEqual([{ slug: "tle", name: "Tle", count: 1 }])
    expect(text).not.toMatch(/Intégrales|Limites|Dérivées|1ère|Fiche des suites/)
    expect((await read("mathematiques?niveau=1ere")).status).toBe(404)
  })())

it("CC-12 : une matière, un niveau ou une série inconnus ou forgés, une série sans son niveau : introuvables", () =>
  inRollback(async () => {
    await (await publicCatalog()).course("tle", "mathematiques")
    const queries = ["niveau=inconnu", "serie=d", "niveau=tle&serie=inconnue", "niveau=tle&serie=a", "niveau=tle&serie[]=d"]
    const paths = [
      "inconnue",
      ...[...queries, "niveau[]=tle", "niveau[x]=tle", "niveau%5B%5D=tle"].map((query) => `mathematiques?${query}`),
    ]
    for (const path of paths) expect((await read(path)).status, path).toBe(404)
    for (const path of ["mathematiques?niveau=", "mathematiques?niveau=%20&serie=", "mathematiques?page[]=2", "mathematiques?page=abc"])
      expect(await read(path), path).toMatchObject({ status: 200, json: { selectedLevel: null, page: 1 } })
  })())

it("CC-13 : une matière sans cours publié se lit vide", () =>
  inRollback(async () => {
    await (await publicCatalog()).course("tle", "mathematiques", { status: "draft" })
    expect(await read("mathematiques")).toMatchObject({ status: 200, json: { totalCount: 0, levels: [], groups: [] } })
  })())

it("CC-11 : 24 cartes par page, le compte du niveau reste entier, hors bornes la page la plus proche", () =>
  inRollback(async () => {
    const { course } = await publicCatalog()
    for (let index = 10; index < 22; index++) await course("3eme", "mathematiques", { name: `Cours 3e ${index}` })
    for (let index = 10; index < 28; index++) await course("tle", "mathematiques", { name: `Cours Tle ${index}` })
    const first = (await read("mathematiques")).json
    expect([first.page, first.pages]).toEqual([1, 2])
    expect(sizes(first)).toEqual([
      ["3eme", 12, 12],
      ["tle", 18, 12],
    ])
    for (const query of ["page=2", "page=9", "after_level=tle&page=2"]) {
      const { json } = await read(`mathematiques?${query}`)
      expect([json.page, sizes(json)], query).toEqual([2, [["tle", 18, 6]]])
      expect(json.canonical).toBe("https://lnclass.com/matieres/mathematiques")
    }
  })())

it("CC-20 : la même page pour tous, sans cache partagé, et un cours archivé disparaît", () =>
  inRollback(async () => {
    const { course, unpublish } = await publicCatalog()
    const suites = await course("tle", "mathematiques", { name: "Suites" })
    await expectRights("GET /api/matieres/mathematiques", { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 })
    const before = await read("mathematiques")
    expect(before.headers.get("Cache-Control")).not.toMatch(/public/)
    expect(names(before.json)).toEqual(["Suites"])
    await unpublish(suites, "archived")
    expect(names((await read("mathematiques")).json)).toEqual([])
  })())
