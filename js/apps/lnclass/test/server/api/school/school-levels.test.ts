import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { SchoolLevelsReply } from "#contracts/school/school-levels.ts"
import schoolLevels from "#server/api/school/school-levels.routes.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(schoolLevels)

const levels = (schoolPublicId: string) => visitor().get<SchoolLevelsReply>(`/api/schools/${schoolPublicId}/levels`)

it(
  "un visiteur lit les niveaux qui ont une classe active, dans l'ordre, sans rien des classes",
  inRollback(async () => {
    const school = await create("schools")
    const troisieme = await create("levels", { name: "3ème", position: 4 })
    const sixieme = await create("levels", { name: "6ème", position: 1 })
    await create("classrooms", { school_id: school.id, level_id: troisieme.id })
    await create("classrooms", { school_id: school.id, level_id: sixieme.id })
    await create("classrooms", { school_id: school.id, status: "archived" })

    const { status, json } = await levels(school.public_id)

    expect(status).toBe(200)
    expect(json).toEqual({ levels: [sixieme, troisieme].map(({ slug, name }) => ({ slug, name })) })
  }),
)

it(
  "établissement sans classe active, fermé ou inconnu : une liste vide",
  inRollback(async () => {
    const closed = await create("schools", { status: "draft" })
    await create("classrooms", { school_id: closed.id })
    for (const publicId of [(await create("schools")).public_id, closed.public_id, "sch-inconnu"]) {
      const { status, json } = await levels(publicId)
      expect([status, json], publicId).toEqual([200, { levels: [] }])
    }
  }),
)

it(
  "la 31e demande d'une minute reçoit 429",
  inRollback(async () => {
    for (let i = 0; i < 30; i++) expect((await levels("sch-inconnu")).status).toBe(200)
    expect((await levels("sch-inconnu")).status).toBe(429)
  }),
)
