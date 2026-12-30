import { describe, expect, it } from "vitest"
import { DrenasQuery } from "#server/infrastructure/school/queries/drenas-query.ts"
import { classroom, database, drena, inRollback, school } from "./support.ts"

database()

const query = new DrenasQuery()

describe("DrenasQuery", () => {
  it(
    "aucune DRENA, aucune ligne",
    inRollback(async () => {
      expect(await query.call()).toEqual([])
    }),
  )

  it(
    "triées par nom, avec leurs établissements et leurs classes comptés",
    inRollback(async () => {
      const yamoussoukro = await drena("Yamoussoukro")
      const abidjan = await drena("Abidjan 1")
      const lycee = await school({ drena_id: abidjan.id })
      await school({ drena_id: abidjan.id })
      for (const _ of [1, 2]) await classroom({ school_id: lycee.id })
      expect(await query.call()).toEqual([
        { publicId: abidjan.public_id, slug: "drena-abidjan-1", name: "Abidjan 1", schoolsCount: 2, classroomsCount: 2 },
        { publicId: yamoussoukro.public_id, slug: "drena-yamoussoukro", name: "Yamoussoukro", schoolsCount: 0, classroomsCount: 0 },
      ])
    }),
  )

  it(
    "une DRENA par son public_id, ou rien",
    inRollback(async () => {
      const abidjan = await drena("Abidjan 1")
      await classroom({ school_id: (await school({ drena_id: abidjan.id })).id })
      await drena("Abidjan 2")
      const row = { publicId: abidjan.public_id, slug: "drena-abidjan-1", name: "Abidjan 1", schoolsCount: 1, classroomsCount: 1 }
      expect(await query.find({ publicId: abidjan.public_id })).toEqual(row)
      expect(await query.find({ publicId: "inconnu" })).toBeNull()
      expect(await query.find({ publicId: String(abidjan.id) })).toBeNull()
    }),
  )
})
