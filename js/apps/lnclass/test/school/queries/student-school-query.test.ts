import { describe, expect, it } from "vitest"
import { StudentSchoolQuery } from "#server/infrastructure/school/queries/student-school-query.ts"
import { classroom, countQueries, database, daysAgo, drena, inRollback, school, student, update } from "./support.ts"

database()

const schoolOf = (studentId: number | null) => new StudentSchoolQuery().call({ studentId })
const studentOf = async (attributes: Parameters<typeof school>[0] = {}) =>
  (await student({ classroom: await classroom({ school_id: (await school(attributes)).id }) })).id

describe("StudentSchoolQuery", () => {
  it(
    "le nom, le sigle, la DRENA et le type de l'établissement de sa classe, rien d'autre",
    inRollback(async () => {
      const id = await studentOf({
        name: "Collège Moderne 1 de Tiassalé",
        sigle: "CM1T",
        school_type: "private",
        drena_id: (await drena("Agboville")).id,
      })
      const row = { name: "Collège Moderne 1 de Tiassalé", sigle: "CM1T", drenaName: "Agboville", schoolType: "private" }
      expect(await schoolOf(id)).toEqual(row)
    }),
  )

  it(
    "sans sigle, ou sigle vide : null",
    inRollback(async () => {
      for (const sigle of [null, " "]) expect((await schoolOf(await studentOf({ sigle })))?.sigle).toBeNull()
    }),
  )

  it(
    "celui de sa propre classe seulement",
    inRollback(async () => {
      const neighbour = await studentOf({ name: "Lycée voisin" })
      const mine = await studentOf({ name: "Mon lycée" })
      expect([(await schoolOf(mine))?.name, (await schoolOf(neighbour))?.name]).toEqual(["Mon lycée", "Lycée voisin"])
    }),
  )

  it(
    "sans classe, classe quittée ou archivée : null",
    inRollback(async () => {
      expect(await schoolOf((await student()).id)).toBeNull()
      expect(await schoolOf((await student({ classroom: await classroom(), leftAt: daysAgo(1) })).id)).toBeNull()
      const room = await classroom()
      const { id } = await student({ classroom: room })
      await update("classrooms", room.id, { status: "archived", archived_at: new Date() })
      expect(await schoolOf(id)).toBeNull()
    }),
  )

  it(
    "un identifiant inconnu ou absent : null, en une requête au plus",
    inRollback(async () => {
      const id = await studentOf()
      expect([await schoolOf(0), await schoolOf(null)]).toEqual([null, null])
      expect([await countQueries(() => schoolOf(null)), await countQueries(() => schoolOf(id))]).toEqual([0, 1])
    }),
  )
})
