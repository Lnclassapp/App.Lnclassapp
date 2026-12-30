import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { LevelClassroomsReply } from "#contracts/school/level-classrooms.ts"
import levelClassrooms from "#server/api/school/level-classrooms.routes.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(levelClassrooms)

const classrooms = (schoolPublicId: string, slug: string) =>
  visitor().get<LevelClassroomsReply>(`/api/schools/${schoolPublicId}/levels/${slug}/classrooms`)

it(
  "les classes actives du niveau par nom : leur nom et si elles sont complètes, rien d'autre",
  inRollback(async () => {
    const school = await create("schools")
    const level = await create("levels")
    const inLevel = { school_id: school.id, level_id: level.id }
    const deux = await create("classrooms", { ...inLevel, name: "3e 2" })
    const un = await create("classrooms", { ...inLevel, name: "3e 1", max_students: 1 })
    await create("classrooms", { ...inLevel, name: "3e 3", status: "archived" })
    await create("classroom_students", { classroom_id: un.id, primary: true })
    await create("classroom_students", { classroom_id: deux.id, primary: true })

    const { status, json } = await classrooms(school.public_id, level.slug)

    expect(status).toBe(200)
    // Ni effectif, ni plafond, ni enseignant, ni élève, ni jeton (IL-04).
    expect(json).toEqual({
      classrooms: [
        { publicId: un.public_id, name: "3e 1", full: true },
        { publicId: deux.public_id, name: "3e 2", full: false },
      ],
    })
  }),
)

it(
  "niveau sans classe active, établissement fermé ou inconnu : une liste vide",
  inRollback(async () => {
    const closed = await create("schools", { status: "inactive" })
    const level = await create("levels")
    await create("classrooms", { school_id: closed.id, level_id: level.id })
    for (const [school, slug] of [
      [(await create("schools")).public_id, level.slug],
      [closed.public_id, level.slug],
      ["sch-inconnu", "3eme"],
    ] as const) {
      const { status, json } = await classrooms(school, slug)
      expect([status, json], school).toEqual([200, { classrooms: [] }])
    }
  }),
)

it(
  "la 31e demande d'une minute reçoit 429",
  inRollback(async () => {
    for (let i = 0; i < 30; i++) expect((await classrooms("sch-inconnu", "3eme")).status).toBe(200)
    expect((await classrooms("sch-inconnu", "3eme")).status).toBe(429)
  }),
)
