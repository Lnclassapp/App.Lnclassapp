import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { MaterialsModel } from "#contracts/teams/materials.ts"
import materials from "#server/api/teams/materials.routes.ts"
import { createCourse, createMaterial, createTeacher } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, countOf, invalid, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(materials)

const PATH = "/api/teams/materials"
const input = (given: Record<string, string> = {}) => ({ name: "SVT", shortname: "SVT", category: "science", ...given })
const svt = () => createMaterial("SVT", { shortname: "SVT" })
const rows = () => db().selectFrom("materials").select(["slug", "name", "shortname", "category"]).orderBy("name").execute()

it(
  "réservé à l'équipe",
  inRollback(async () => {
    await svt()
    await expectRights(`GET ${PATH}`, teamOnly(200))
    await expectRights(`GET ${PATH}/new`, teamOnly(200))
    await expectRights(`GET ${PATH}/svt/edit`, teamOnly(200))
    await expectRights(`POST ${PATH}`, teamOnly(200), { body: input({ name: "Latin", shortname: "Lat" }) })
    await expectRights(`PATCH ${PATH}/svt`, teamOnly(200), { body: input() })
    await expectRights(`PUT ${PATH}/svt`, teamOnly(200), { body: input() })
    await expectRights(`DELETE ${PATH}/svt`, teamOnly(200))
    expect(await countOf("materials")).toBe(1)
  }),
)

it(
  "la liste par nom, avec la catégorie et les usages",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, PATH)).toEqual({ materials: [] })
    const physics = await createMaterial("Physique", { shortname: "PC", category: "literature" })
    await createMaterial("Anglais", { shortname: "Ang", category: "other" })
    await createCourse({ material: physics })
    await createTeacher(await create("schools"), { materials: [physics] })
    expect(await modelOf<MaterialsModel>(team, PATH)).toEqual({
      materials: [
        { slug: "anglais", name: "Anglais", shortname: "Ang", category: "other", coursesCount: 0, teachersCount: 0 },
        { slug: "physique", name: "Physique", shortname: "PC", category: "literature", coursesCount: 1, teachersCount: 1 },
      ],
    })
  }),
)

it(
  "crée une matière tracée ; aucune catégorie n'est choisie d'avance",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/new`)).toEqual({ values: { name: "", shortname: "", category: null } })
    expect(await team.post(PATH, input())).toMatchObject(said("Matière « SVT » créée."))
    expect(await rows()).toEqual([{ slug: "svt", name: "SVT", shortname: "SVT", category: "science" }])
    expect((await audits()).map(({ action }) => action)).toEqual(["taxonomy.changed"])
  }),
)

it(
  "sans catégorie, ou nom ou abréviation déjà pris : refusé sur le champ, rien n'est créé",
  inRollback(async () => {
    const team = await signInAs("team")
    expect(await team.post(PATH, { name: "SVT", shortname: "SVT" })).toMatchObject(
      invalid({ category: ["Choisissez une catégorie : elle donne sa couleur et son icône à la matière."] }),
    )
    expect(await countOf("materials")).toBe(0)
    await createMaterial("SVT", { shortname: "Bio" })
    expect(await team.post(PATH, input())).toMatchObject(invalid({ name: ["Une matière porte déjà ce nom."] }))
    expect(await team.post(PATH, input({ name: "Biologie", shortname: "Bio" }))).toMatchObject(
      invalid({ shortname: ["Une matière porte déjà cet abrégé."] }),
    )
    expect((await team.post(PATH, {})).status).toBe(400)
    // Un champ d'une autre forme est ignoré, comme s'il manquait.
    expect(await team.post(PATH, { ...input({ name: "Espagnol", shortname: "Esp" }), category: ["science"] })).toMatchObject(
      invalid({ category: [expect.any(String)] }),
    )
    expect(await countOf("materials")).toBe(1)
  }),
)

it(
  "modifier : fiche remplie, catégorie changée, code gardé, saisie invalide refusée",
  inRollback(async () => {
    await svt()
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/svt/edit`)).toEqual({ slug: "svt", values: input() })
    const renamed = input({ name: "Sciences de la vie", category: "other" })
    expect(await team.patch(`${PATH}/svt`, renamed)).toMatchObject(said("Matière « Sciences de la vie » enregistrée."))
    expect(await rows()).toEqual([{ slug: "svt", ...renamed }])
    expect(await team.patch(`${PATH}/svt`, input({ shortname: "" }))).toMatchObject(
      invalid({ shortname: ["Saisissez l'abrégé de la matière."] }),
    )
  }),
)

it(
  "une matière inconnue : 404",
  inRollback(async () => {
    const team = await signInAs("team")
    const replies = [await team.get(`${PATH}/latin/edit`), await team.patch(`${PATH}/latin`, input()), await team.delete(`${PATH}/latin`)]
    expect(replies.map(({ status }) => status)).toEqual([404, 404, 404])
  }),
)

it(
  "supprimer : une matière libre part ; celle d'une fiche de cours ou d'un enseignant reste, avec la raison",
  inRollback(async () => {
    await createCourse({ material: await svt() })
    await createTeacher(await create("schools"), { materials: [await createMaterial("Latin")] })
    await createMaterial("Grec")
    const team = await signInAs("team")
    expect(await team.delete(`${PATH}/grec`)).toMatchObject(said("Matière supprimée."))
    const reason = "Cette matière est utilisée par une fiche de cours ou un enseignant : elle ne peut pas être supprimée."
    for (const slug of ["svt", "latin"]) expect(await team.delete(`${PATH}/${slug}`)).toMatchObject(refusedWith(reason))
    expect(await countOf("materials")).toBe(2)
  }),
)
