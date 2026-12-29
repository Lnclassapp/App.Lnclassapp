import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { NewSchoolClassroomModel } from "#contracts/teams/school-classrooms.ts"
import routes from "#server/api/teams/school-classrooms.routes.ts"
import { events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { names, outsiders, seen, structure, YEAR } from "./structure-support.ts"

withDatabase()
testApp(routes)

const path = ({ public_id }: { public_id: string }) => `/api/teams/schools/${public_id}/classrooms` as const
const form = (given: object = {}) => ({ level_slug: "tle", series_slug: "d", name: "Tle D 7", max_students: "60", ...given })
const invalid = (errors: object) => ({ status: 422, json: { errors } })

it(
  "l'équipe seule ; un établissement inconnu donne 404",
  inRollback(async () => {
    const { school } = await structure()
    await expectRights(`GET ${path(school)}/new`, { ...outsiders, team: 200 })
    await expectRights(`POST ${path(school)}`, { ...outsiders, team: 200 }, { body: form() })
    const member = await signInAs("team")
    const unknown = path({ public_id: "inconnu" })
    expect([(await member.get(`${unknown}/new`)).status, (await member.post(unknown, form())).status]).toEqual([404, 404])
    expect(await names()).toEqual([])
  }),
)

it(
  "la fenêtre : niveaux par rang, séries rangées sous le leur, 80 élèves ; un collège n'a que le premier cycle",
  inRollback(async () => {
    const { school, schoolWith } = await structure()
    const member = await signInAs("team")
    const { json } = await member.get<NewSchoolClassroomModel>(`${path(school)}/new`)
    expect(json).toEqual({
      schoolPublicId: school.public_id,
      schoolName: school.name,
      schoolYear: YEAR,
      levels: [
        { slug: "6eme", name: "6ème" },
        { slug: "5eme", name: "5ème" },
        { slug: "tle", name: "Tle" },
      ],
      seriesGroups: [{ level: "Tle", series: [{ slug: "d", name: "D" }] }],
      maxStudents: 80,
    })
    const college = await schoolWith({ cycle: "first" })
    const limited = (await member.get<NewSchoolClassroomModel>(`${path(college)}/new`)).json
    expect([limited.levels.map(({ slug }) => slug), limited.seriesGroups]).toEqual([["6eme", "5eme"], []])
  }),
)

it(
  "CL-01, CL-04 : la classe est de l'année en cours, avec son lien ; dite par son nom, et comptée",
  inRollback(async () => {
    const { school, levels, d } = await structure()
    const member = await signInAs("team")
    const reply = seen(await member.post(path(school), form()))
    const created = await db().selectFrom("classrooms").selectAll().executeTakeFirstOrThrow()
    expect(reply).toEqual({
      status: 200,
      json: { publicId: created.public_id, flash: { kind: "notice", message: "La classe Tle D 7 est créée." } },
    })
    const expected = { school_id: school.id, level_id: levels.tle.id, series_id: d.id, name: "Tle D 7", max_students: 60 }
    expect(created).toMatchObject({ ...expected, status: "active", school_year: YEAR })
    expect(created.link_token).toMatch(/^[0-9a-f]{12}$/)
    expect(await events("class_created")).toMatchObject([
      { user_id: member.user.id, classroom_id: created.id, properties: { level: "tle" } },
    ])
    // Sans série ni plafond : 80 par défaut.
    await member.post(path(school), { level_slug: "6eme", series_slug: "", name: "6ème 5" })
    const second = await db().selectFrom("classrooms").selectAll().where("name", "=", "6ème 5").executeTakeFirstOrThrow()
    expect(second).toMatchObject({ series_id: null, max_students: 80 })
  }),
)

it(
  "un nom déjà pris dans l'établissement et l'année est refusé ; ailleurs, ou l'an dernier, il est libre",
  inRollback(async () => {
    const { school, schoolWith, open } = await structure()
    const member = await signInAs("team")
    await open("Tle D 7", "tle", { school_id: (await schoolWith()).id })
    await open("Tle D 7", "tle", { school_year: "2020-2021" })
    expect((await member.post(path(school), form())).status).toBe(200)
    expect(seen(await member.post(path(school), form({ max_students: "45" })))).toEqual(
      invalid({ name: ["Une classe de cet établissement porte déjà ce nom cette année."] }),
    )
    expect(await names()).toHaveLength(3)
  }),
)

it.each([
  ["une série fermée au niveau", { level_slug: "6eme" }, { series_slug: ["Cette série n'est pas ouverte à ce niveau."] }],
  [
    "un nom vide et plus de 150 élèves",
    { name: " ", max_students: "151" },
    { name: ["Indiquez le nom de la classe."], max_students: ["Le nombre maximal d'élèves va de 1 à 150."] },
  ],
])("CL-01 : %s : refusé, rien n'est écrit", async (_title, given, errors) => {
  await inRollback(async () => {
    const { school } = await structure()
    expect(seen(await (await signInAs("team")).post(path(school), form(given)))).toEqual(invalid(errors))
    expect(await names()).toEqual([])
  })()
})

it.each([
  ["inactive", "Cet établissement est désactivé : il ne reçoit plus de nouvelle classe."],
  ["draft", "Cet établissement est en brouillon : activez-le avant d'y ajouter une classe."],
])("un établissement « %s » ne reçoit pas de classe, et dit pourquoi", async (status, message) => {
  await inRollback(async () => {
    const { schoolWith } = await structure()
    const closed = await schoolWith({ status })
    expect(seen(await (await signInAs("team")).post(path(closed), form()))).toEqual(invalid({ base: [message] }))
    expect(await names()).toEqual([])
  })()
})
