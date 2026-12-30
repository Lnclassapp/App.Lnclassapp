import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { DepartedTeachersModel } from "#contracts/school-admin/departed-teachers.ts"
import routes from "#server/api/school-admin/departed-teachers.routes.ts"
import { attach, daysAgo, material, school, teaches, update } from "../../../school/queries/support.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { departed, rankNoteOf } from "./people-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/teachers/departed"

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const other = await school({ name: "Lycée Classique d'Abidjan" })
  const admin = await direction(here)
  const at = new Date("2026-09-28T10:00:00Z")
  const awa = await departed(here, admin.user, { first_name: "Awa", last_name: "Koné", at })
  await teaches(awa, here, [await material("Mathématiques")])
  return { here, other, admin, at, awa }
}

describe("GET /school-admin/teachers/departed", () => {
  it(
    "les retirés d'ici, rattachés ailleurs depuis ou non, sans dire où ; ceux d'un autre établissement, jamais",
    inRollback(async () => {
      const { here, other, admin, at, awa } = await setup()
      const yao = await departed(here, admin.user, { first_name: "Yao", last_name: "Ailleurs", at: daysAgo(1, at) })
      await attach(yao, other, { primary: true })
      await departed(other, admin.user, { last_name: "DeB" })
      const { status, json, text } = await admin.get(PATH)
      expect([status, json]).toEqual([
        200,
        {
          schoolName: "Lycée Moderne de Bouaké",
          teachers: [
            {
              ...{ publicId: awa.public_id, name: "Awa Koné", detachedAt: "2026-09-28T10:00:00.000Z" },
              materials: [{ name: "Mathématiques", category: "science" }],
            },
            { publicId: yao.public_id, name: "Yao Ailleurs", detachedAt: "2026-09-27T10:00:00.000Z", materials: [] },
          ],
          manageable: true,
          rankNote: null,
        },
      ])
      for (const hidden of ["Classique", "DeB"]) expect(text).not.toContain(hidden)
    }),
  )

  it(
    "établissement inactif : la liste, sans « Réintégrer » ni note",
    inRollback(async () => {
      const { here, admin } = await setup()
      await update("schools", here.id, { status: "inactive" })
      const { json } = await admin.get<DepartedTeachersModel>(PATH)
      expect([json.teachers.length, json.manageable, json.rankNote]).toEqual([1, false, null])
    }),
  )

  it(
    "ED-33, ED-35 : la vie scolaire lit la liste et la note, qui n'est dite que s'il y a un geste à cacher",
    inRollback(async () => {
      const { here, other } = await setup()
      const seen = async (of: typeof here, position: "deputy" | "educator" | "secretary") => {
        const { json } = await (await direction(of, position)).get<DepartedTeachersModel>(PATH)
        return [json.teachers.length, json.manageable, json.rankNote]
      }
      for (const position of ["educator", "secretary"] as const)
        expect(await seen(here, position)).toEqual([1, false, rankNoteOf(position)])
      expect(await seen(here, "deputy")).toEqual([1, true, null])
      expect(await seen(other, "educator")).toEqual([0, false, null])
    }),
  )

  it(
    "droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}`)),
  )
})
