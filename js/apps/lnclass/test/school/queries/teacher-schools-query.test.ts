import { describe, expect, it } from "vitest"
import { TeacherSchoolsQuery } from "#server/infrastructure/school/queries/teacher-schools-query.ts"
import { attach, countQueries, DAY, database, drena, inRollback, school, teacher } from "./support.ts"

database()

const schools = (teacherId: number, currentSchoolId: number | null = null) => new TeacherSchoolsQuery().call({ teacherId, currentSchoolId })

describe("TeacherSchoolsQuery", () => {
  it(
    "le principal d'abord, puis par date de rattachement, avec leur DRENA et l'établissement courant, sans identifiant de la base",
    inRollback(async () => {
      const abobo = await drena("Abidjan 2")
      const bouake = await drena("Bouaké 1")
      const primary = await school({ drena_id: abobo.id, name: "Lycée moderne d'Abobo", sigle: "LMA" })
      const older = await school({ drena_id: bouake.id, name: "Collège Saint-Michel" })
      const newer = await school({ drena_id: abobo.id, name: "Collège Notre-Dame" })
      const user = await teacher({ school: null })
      const at = new Date("2026-10-01T08:00:00Z")
      await attach(user, newer, { at: new Date(at.getTime() + 2 * DAY) })
      await attach(user, primary, { primary: true, at: new Date(at.getTime() + DAY) })
      await attach(user, older, { at })
      await teacher()
      expect(await schools(user.id, older.id)).toEqual([
        { publicId: primary.public_id, name: primary.name, sigle: "LMA", drenaName: "Abidjan 2", primary: true, current: false },
        { publicId: older.public_id, name: older.name, sigle: null, drenaName: "Bouaké 1", primary: false, current: true },
        { publicId: newer.public_id, name: newer.name, sigle: null, drenaName: "Abidjan 2", primary: false, current: false },
      ])
    }),
  )

  it(
    "un enseignant sans établissement n'en a aucun, en une requête",
    inRollback(async () => {
      const { id } = await teacher({ school: null })
      expect(await countQueries(async () => expect(await schools(id)).toEqual([]))).toBe(1)
    }),
  )
})
