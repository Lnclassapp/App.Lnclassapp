import { describe, expect, it } from "vitest"
import { SchoolOptionsQuery } from "#server/infrastructure/school/queries/school-options-query.ts"
import { database, drena, inRollback, school } from "./support.ts"

database()

const query = new SchoolOptionsQuery()

describe("SchoolOptionsQuery", () => {
  it(
    "les DRENA sont triées par nom",
    inRollback(async () => {
      const yamoussoukro = await drena("Yamoussoukro")
      const abidjan = await drena("Abidjan 2")
      expect(await query.drenas()).toEqual([
        { publicId: abidjan.public_id, slug: "drena-abidjan-2", name: "Abidjan 2" },
        { publicId: yamoussoukro.public_id, slug: "drena-yamoussoukro", name: "Yamoussoukro" },
      ])
    }),
  )

  it(
    "les établissements d'une DRENA, actifs par défaut, triés par nom",
    inRollback(async () => {
      const { id: drena_id, public_id: drenaPublicId } = await drena()
      const lycee = await school({ drena_id, name: "Lycée Moderne" })
      const college = await school({ drena_id, name: "Collège Bellevue" })
      const closed = await school({ drena_id, name: "Collège Fermé", status: "inactive" })
      await school({ name: "Ailleurs" })
      expect(await query.schoolsFor({ drenaPublicId })).toEqual([
        { publicId: college.public_id, name: "Collège Bellevue" },
        { publicId: lycee.public_id, name: "Lycée Moderne" },
      ])
      expect(await query.schoolsFor({ drenaPublicId, status: "inactive" })).toEqual([{ publicId: closed.public_id, name: "Collège Fermé" }])
    }),
  )
})
