import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { compareNaturally, LevelClassroomsQuery } from "#server/infrastructure/classroom/queries/level-classrooms-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(async () => {
  vi.useRealTimers()
  await database.drop()
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-16T12:00:00Z") })
})

async function setup() {
  const school = await create("schools", { name: "Lycée Moderne de Cocody" })
  const level = await create("levels", { name: "3ème" })
  const classroom = (name: string, attributes: object = {}) =>
    create("classrooms", { school_id: school.id, level_id: level.id, name, ...attributes })
  const deux = await classroom("3e 2")
  const dix = await classroom("3e 10")
  const un = await classroom("3e 1", { max_students: 2 })
  const read = (input: object = {}) =>
    new LevelClassroomsQuery().call({ schoolPublicId: school.public_id, levelSlug: level.slug, ...input })
  return { school, level, classroom, un, deux, dix, read }
}
const names = (rows: { name: string }[]) => rows.map((row) => row.name)

describe("LevelClassroomsQuery", () => {
  it(
    "IL-04 : les classes actives du niveau, « 3e 2 » avant « 3e 10 », avec leur nom et « complète », rien d'autre",
    inRollback(async () => {
      const { un, deux, dix, read } = await setup()
      await create("teacher_classrooms", { classroom_id: un.id })
      await create("classroom_students", { classroom_id: un.id })

      expect(await read()).toEqual([
        { publicId: un.public_id, name: "3e 1", full: false },
        { publicId: deux.public_id, name: "3e 2", full: false },
        { publicId: dix.public_id, name: "3e 10", full: false },
      ])
    }),
  )

  it(
    "IL-05 : complète quand l'effectif actif atteint le plafond ; un élève parti ne compte pas",
    inRollback(async () => {
      const { un, read } = await setup()
      await create("classroom_students", { classroom_id: un.id })
      const gone = await create("classroom_students", { classroom_id: un.id })
      expect((await read()).map((row) => row.full)).toEqual([true, false, false])

      await db().updateTable("classroom_students").set({ left_at: new Date() }).where("id", "=", gone.id).execute()
      expect((await read()).map((row) => row.full)).toEqual([false, false, false])
    }),
  )

  it(
    "IL-06, IL-07 : ni les archivées, ni celles d'une autre année, d'un autre niveau ou établissement",
    inRollback(async () => {
      const { classroom, read } = await setup()
      await classroom("3e 4", { status: "archived" })
      await classroom("3e 5", { school_year: "2020-2021" })
      await classroom("6e 1", { level_id: (await create("levels")).id })
      await classroom("3e 6", { school_id: (await create("schools")).id })

      expect(names(await read())).toEqual(["3e 1", "3e 2", "3e 10"])
      expect(names(await read({ schoolYear: "2020-2021" }))).toEqual(["3e 5"])
    }),
  )

  it(
    "IL-06, ADR-0085 §4.2 : rien pour un niveau sans classe ou absent, un établissement inconnu, en brouillon ou désactivé",
    inRollback(async () => {
      const { school, read } = await setup()
      expect(await read({ levelSlug: (await create("levels")).slug })).toEqual([])
      expect(await read({ levelSlug: null })).toEqual([])
      expect(await read({ schoolPublicId: "sch-inconnu" })).toEqual([])
      for (const status of ["draft", "inactive"]) {
        await db().updateTable("schools").set({ status }).where("id", "=", school.id).execute()
        expect(await read(), status).toEqual([])
      }
    }),
  )

  it("tri naturel : les nombres comme des nombres, avant le texte ; un préfixe avant son prolongement", () => {
    expect(["Tle D 10", "Tle D", "Tle D 2", "3e 1", "Tle A 1"].sort(compareNaturally)).toEqual([
      "3e 1",
      "Tle A 1",
      "Tle D",
      "Tle D 2",
      "Tle D 10",
    ])
  })
})
