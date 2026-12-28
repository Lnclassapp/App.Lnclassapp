import { describe, expect, it } from "vitest"
import { SchoolLevelsQuery } from "#server/infrastructure/school/queries/school-levels-query.ts"
import { classroom, database, inRollback, level, school, update } from "./support.ts"

database()

async function setup() {
  const here = await school()
  const troisieme = await level("3ème", 4)
  const sixieme = await level("6ème", 1)
  const seconde = await level("2nde", 5)
  for (const [level_id, name] of [
    [troisieme.id, "3e 2"],
    [troisieme.id, "3e 1"],
    [sixieme.id, "6e 1"],
  ] as const) {
    await classroom({ school_id: here.id, level_id, name })
  }
  const levels = (schoolPublicId: string | null = here.public_id, options: { schoolYear?: string } = {}) =>
    new SchoolLevelsQuery().call({ schoolPublicId, ...options })
  return { here, seconde, levels }
}

describe("SchoolLevelsQuery", () => {
  it(
    "les niveaux d'une classe active de l'année, une fois chacun, dans l'ordre du référentiel, et rien d'autre",
    inRollback(async () => {
      const { levels } = await setup()
      expect(await levels()).toEqual([
        { slug: "6eme", name: "6ème" },
        { slug: "3eme", name: "3ème" },
      ])
    }),
  )

  it(
    "ni classes archivées, ni autre année, ni autre établissement",
    inRollback(async () => {
      const { here, seconde, levels } = await setup()
      const given = { school_id: here.id, level_id: seconde.id }
      await classroom({ ...given, status: "archived" })
      await classroom({ ...given, school_year: "2020-2021" })
      await classroom({ level_id: seconde.id })
      expect((await levels()).map(({ slug }) => slug)).not.toContain("2nde")
      expect((await levels(here.public_id, { schoolYear: "2020-2021" })).map(({ slug }) => slug)).toEqual(["2nde"])
    }),
  )

  it(
    "aucun niveau sans classe active, ni pour un établissement en brouillon, inactif ou inconnu",
    inRollback(async () => {
      const { here, levels } = await setup()
      expect(await levels((await school()).public_id)).toEqual([])
      expect(await levels("sch-inconnu")).toEqual([])
      expect(await levels(null)).toEqual([])
      for (const status of ["draft", "inactive"]) {
        await update("schools", here.id, { status })
        expect(await levels(), status).toEqual([])
      }
    }),
  )
})
