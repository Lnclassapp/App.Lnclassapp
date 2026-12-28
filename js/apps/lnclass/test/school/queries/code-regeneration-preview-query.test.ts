import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { describe, expect, it } from "vitest"
import { CodeRegenerationPreviewQuery } from "#server/infrastructure/school/queries/code-regeneration-preview-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { classroom, currentYear, database, drena, inRollback, lastYear, level, school } from "./support.ts"

database()

const query = new CodeRegenerationPreviewQuery()
const select = (params: Record<string, string> = {}) => SchoolSelection.from(params)

async function setup() {
  const abidjan = await drena("Abidjan 1")
  const lycee = await school({ drena_id: abidjan.id, name: "Lycée Moderne de Cocody" })
  const college = await school({ drena_id: abidjan.id, name: "Collège Saint Paul", status: "draft" })
  await school({ drena_id: (await drena("Bouaké")).id, name: "Lycée de Bouaké" })
  const level_id = (await level()).id
  await classroom({ school_id: lycee.id, level_id, name: "6e 1" })
  await classroom({ school_id: lycee.id, level_id, name: "6e 2", status: "archived" })
  await classroom({ school_id: lycee.id, level_id, name: "6e 3", school_year: lastYear() })
  await classroom({ school_id: college.id, level_id, name: "6e 1" })
  return { drena: abidjan.public_id, lycee, year: currentYear() }
}

describe("CodeRegenerationPreviewQuery", () => {
  it(
    "les codes d'établissement comptent la liste, comme le dépôt, sans année",
    inRollback(async () => {
      const { drena, year } = await setup()
      expect(await query.call({ target: "school_codes", selection: select({ drena }), schoolYear: year })).toEqual({
        target: "school_codes",
        count: 2,
        scope: { drenaName: "Abidjan 1", schoolName: null },
        schoolYear: null,
      })
      const draft = select({ status: "draft" })
      const { count } = await query.call({ target: "school_codes", selection: draft, schoolYear: null })
      const createdBefore = new Date(Date.now() + 60_000)
      expect(count).toBe(await new SchoolRepository().countForCodeRegeneration({ selection: draft, createdBefore }))
      expect(count).toBe(1)
      expect((await query.call({ target: "school_codes", selection: select(), schoolYear: null })).count).toBe(3)
    }),
  )

  it(
    "les liens de classe comptent les classes actives, de l'année ou de toutes",
    inRollback(async () => {
      const { drena, year } = await setup()
      const count = async (schoolYear: string | null) =>
        (await query.call({ target: "classroom_links", selection: select({ drena }), schoolYear })).count
      expect([await count(year), await count(null)]).toEqual([2, 3])
    }),
  )

  it(
    "un établissement est nommé et remplace la DRENA",
    inRollback(async () => {
      const { drena, lycee, year } = await setup()
      const selection = select({ school: lycee.public_id, drena })
      expect(await query.call({ target: "classroom_links", selection, schoolYear: year })).toEqual({
        target: "classroom_links",
        count: 1,
        scope: { drenaName: null, schoolName: "Lycée Moderne de Cocody" },
        schoolYear: year,
      })
    }),
  )

  it(
    "une DRENA ou un établissement inconnu ne compte ni ne nomme rien",
    inRollback(async () => {
      await setup()
      const preview = await query.call({ target: "school_codes", selection: select({ drena: "inconnue" }), schoolYear: null })
      expect(preview).toMatchObject({ count: 0, scope: { drenaName: null, schoolName: null } })
      expect((await query.scope(select({ school: "inconnu" }))).schoolName).toBeNull()
    }),
  )
})
