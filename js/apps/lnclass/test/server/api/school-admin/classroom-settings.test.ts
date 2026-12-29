import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/school-admin/classroom-settings.routes.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { refused } from "../identity/support.ts"
import { audits, classroomOf, daysAgo, enrol, refusal, seen, structure, update } from "../teams/structure-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const path = ({ public_id }: { public_id: string }) => `/api/school-admin/school/classroom-settings/${public_id}` as const
const settings = (given: { suffix?: string; max_students?: number } = {}) => ({ suffix: "2", max_students: 60, ...given })

async function setup() {
  const base = await structure()
  const classroom = await base.open("Tle D 2", "tle", { series_id: base.d.id })
  const stored = async (target: { id: number } = classroom) => {
    const { name, max_students } = await classroomOf(target)
    return [name, max_students]
  }
  const head = (position?: Parameters<typeof direction>[1]) => direction(base.school, position)
  return { ...base, classroom, stored, head }
}

it(
  "la fenêtre garde le préfixe « Tle D »",
  inRollback(async () => {
    const { classroom, head } = await setup()
    expect(seen(await (await head()).get(`${path(classroom)}/edit`))).toEqual({
      status: 200,
      json: {
        archived: false,
        levelSlug: "tle",
        settings: {
          name: "Tle D 2",
          prefix: "Tle D",
          suffix: "2",
          suffixMax: 9,
          freeName: false,
          maxStudents: 80,
          maxStudentsLimit: 150,
          headcount: 0,
        },
      },
    })
  }),
)

it(
  "fixer le plafond de « Tle D 2 » à 60 : enregistré, dit et tracé ; PUT fait de même",
  inRollback(async () => {
    const { school, classroom, stored, head } = await setup()
    const admin = await head()
    const saved = { status: 200, json: { flash: { kind: "notice", message: "Classe Tle D 2 enregistrée." } } }
    expect(seen(await admin.patch(path(classroom), settings()))).toEqual(saved)
    expect(await stored()).toEqual(["Tle D 2", 60])
    expect(await audits()).toMatchObject([
      {
        action: "school.changed",
        actor_id: admin.user.id,
        subject_id: school.id,
        metadata: { change: "classroom_updated", max_students: 60, previous_max_students: 80 },
      },
    ])
    expect(seen(await admin.put(path(classroom), settings({ max_students: 70 })))).toEqual(saved)
    expect(await stored()).toEqual(["Tle D 2", 70])
  }),
)

it(
  "plafond sous l'effectif présent : refusé sous le champ, le plafond reste",
  inRollback(async () => {
    const { classroom, stored, head } = await setup()
    await enrol(classroom, 42)
    refused(await (await head()).patch(path(classroom), settings({ max_students: 40 })), {
      max_students: ["La classe compte déjà 42 élèves : le plafond ne peut pas être plus bas."],
    })
    expect(await stored()).toEqual(["Tle D 2", 80])
  }),
)

it(
  "classe d'un autre établissement ou d'une année passée : 404 à l'ouverture et à l'envoi, inchangée",
  inRollback(async () => {
    const { schoolWith, open, stored, head } = await setup()
    const other = await open("Tle D 2", "tle", { school_id: (await schoolWith()).id })
    const past = await open("Tle D 5", "tle", { school_year: "2020-2021" })
    const admin = await head()
    for (const target of [other, past]) {
      expect((await admin.get(`${path(target)}/edit`)).status).toBe(404)
      expect((await admin.patch(path(target), settings())).status).toBe(404)
    }
    expect([await stored(other), await stored(past)]).toEqual([
      ["Tle D 2", 80],
      ["Tle D 5", 80],
    ])
    expect(await audits()).toEqual([])
  }),
)

it(
  "établissement inactif ou en brouillon : aucun geste, rien n'est écrit",
  inRollback(async () => {
    const { school, classroom, stored, head } = await setup()
    const admin = await head()
    for (const status of ["inactive", "draft"]) {
      await update("schools", school, { status })
      expect((await admin.get(`${path(classroom)}/edit`)).status, status).toBe(403)
      expect((await admin.patch(path(classroom), settings())).status, status).toBe(403)
    }
    expect(await stored()).toEqual(["Tle D 2", 80])
    expect(await audits()).toEqual([])
  }),
)

it(
  "élève, enseignant, équipe et direction sans établissement : 403 ; visiteur : 401",
  inRollback(async () => {
    const { classroom, stored } = await setup()
    await expectOwnSchoolOnly(`GET ${path(classroom)}/edit`)
    await expectOwnSchoolOnly(`PATCH ${path(classroom)}`, settings())
    expect(await stored()).toEqual(["Tle D 2", 80])
    expect(await audits()).toEqual([])
  }),
)

it(
  "archivée entre-temps : la fenêtre le dit, l'envoi est refusé et la page se relit",
  inRollback(async () => {
    const { classroom, stored, head } = await setup()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(0) })
    const admin = await head()
    expect((await admin.get(`${path(classroom)}/edit`)).json).toEqual({ archived: true, levelSlug: "tle" })
    expect(seen(await admin.patch(path(classroom), settings({ suffix: "Bilingue" })))).toEqual(
      refusal(422, "info", "Cette classe est archivée : restaurez-la pour la modifier.", true),
    )
    expect(await stored()).toEqual(["Tle D 2", 80])
  }),
)
