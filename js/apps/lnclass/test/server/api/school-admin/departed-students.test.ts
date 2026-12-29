import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { DepartedStudentsModel } from "#contracts/school-admin/departed-students.ts"
import routes from "#server/api/school-admin/departed-students.routes.ts"
import { assignment, classroom, daysAgo, handIn, lastYear, level, medal, school, student } from "../../../school/queries/support.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/students/departed"

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const past = { status: "archived", school_year: lastYear(), level_id: (await level("3ème")).id }
  const room = await classroom({ ...past, school_id: here.id, name: "3ème 4" })
  const former = (first_name: string, last_name: string, of = room) =>
    student({ first_name, last_name, classroom: of, joinedAt: daysAgo(400), leftAt: daysAgo(10) })
  const awa = await former("Awa", "Koné")
  await medal(await handIn(awa, await assignment(room), 80), "silver")
  const admin = await direction(here)
  const read = async (q = "") => (await admin.get<DepartedStudentsModel>(`${PATH}${q}`)).json
  return { here, past, former, awa, admin, read }
}
const names = ({ students }: DepartedStudentsModel) => students.map(({ displayName }) => displayName)

describe("GET /school-admin/students/departed", () => {
  it(
    "leur dernière classe et ce qu'ils ont rendu ici ; ni note, ni identifiant, ni contact, ni élève d'ailleurs",
    inRollback(async () => {
      const { past, former, awa, admin } = await setup()
      await former("Jean", "Ailleurs", await classroom(past))
      const { status, json, text } = await admin.get(PATH)
      const row = { displayName: "Awa Koné", classroomName: "3ème 4", levelName: "3ème", schoolYear: lastYear(), submittedCount: 1 }
      const students = [{ ...row, medals: { silver: 1 } }]
      expect([status, json]).toEqual([200, { schoolName: "Lycée Moderne de Bouaké", search: "", students, truncated: false }])
      for (const hidden of [awa.public_id, awa.contact ?? "sans contact", "score"]) expect(text).not.toContain(hidden)
    }),
  )

  it(
    "la dernière année d'abord, puis par nom ; la recherche se lit sans accents ni espaces de trop",
    inRollback(async () => {
      const { here, past, former, read } = await setup()
      await former("Aya", "Bamba", await classroom({ ...past, school_id: here.id, school_year: "2019-2020" }))
      await former("Zoé", "Yao")
      expect(names(await read())).toEqual(["Awa Koné", "Zoé Yao", "Aya Bamba"])
      const found = await read("?q=%20%20kone%20")
      expect([found.search, names(found)]).toEqual(["kone", ["Awa Koné"]])
      const none = await read("?q=personne")
      expect([none.search, names(none)]).toEqual(["personne", []])
    }),
  )

  it(
    "aucun départ : une liste vide",
    inRollback(async () => {
      const admin = await direction(await school())
      expect((await admin.get(PATH)).json).toMatchObject({ search: "", students: [], truncated: false })
    }),
  )

  it(
    "droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}`)),
  )
})
