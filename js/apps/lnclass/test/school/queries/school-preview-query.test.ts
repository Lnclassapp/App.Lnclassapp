import { describe, expect, it } from "vitest"
import { SchoolPreviewQuery } from "#server/infrastructure/school/queries/school-preview-query.ts"
import { database, drena, inRollback, school, update } from "./support.ts"

database()

const preview = (schoolId: number | null) => new SchoolPreviewQuery().call({ schoolId })
const cocody = async () => school({ drena_id: (await drena("Abidjan 1")).id, name: "Lycée Moderne de Cocody" })

describe("SchoolPreviewQuery", () => {
  it(
    "un établissement actif donne son nom et celui de sa DRENA, rien d'autre",
    inRollback(async () => {
      expect(await preview((await cocody()).id)).toEqual({ schoolName: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" })
    }),
  )

  it(
    "inactif ou en brouillon : null, comme un inconnu",
    inRollback(async () => {
      const { id } = await cocody()
      expect([await preview(0), await preview(null)]).toEqual([null, null])
      for (const status of ["inactive", "draft"]) {
        await update("schools", id, { status })
        expect(await preview(id), status).toBeNull()
      }
    }),
  )
})
