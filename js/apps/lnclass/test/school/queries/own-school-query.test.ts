import { describe, expect, it } from "vitest"
import { OwnSchoolQuery } from "#server/infrastructure/school/queries/own-school-query.ts"
import { countQueries, database, inRollback, school } from "./support.ts"

database()

const own = (schoolId: number | null) => new OwnSchoolQuery().call({ schoolId })

describe("OwnSchoolQuery", () => {
  it(
    "ce que la direction lit de son établissement, quel que soit son statut, et rien d'autre",
    inRollback(async () => {
      const here = await school({ name: "Lycée Moderne de Bouaké", school_type: "private", status: "inactive" })
      await school({ name: "Lycée Classique d'Abidjan" })
      expect(await own(here.id)).toEqual({
        publicId: here.public_id,
        name: "Lycée Moderne de Bouaké",
        schoolType: "private",
        status: "inactive",
        directionInviteToken: here.direction_invite_token,
        isActive: false,
      })
      expect((await own((await school()).id))?.isActive).toBe(true)
    }),
  )

  it(
    "un établissement inconnu ou absent donne null, en une requête au plus",
    inRollback(async () => {
      const { id } = await school()
      expect(await own(0)).toBeNull()
      expect(await own(null)).toBeNull()
      expect([await countQueries(() => own(null)), await countQueries(() => own(id))]).toEqual([0, 1])
    }),
  )
})
