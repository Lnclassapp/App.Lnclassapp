import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { DepartedTeachersQuery } from "#server/infrastructure/school/queries/departed-teachers-query.ts"
import {
  attach,
  countQueries,
  DAY,
  database,
  daysAgo,
  direction,
  type Id,
  inRollback,
  material,
  school,
  teacher,
  teaches,
  update,
} from "./support.ts"

database()

const overview = ({ id }: Id) => new DepartedTeachersQuery().call({ schoolId: id })

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const other = await school({ name: "Lycée Classique d'Abidjan" })
  const admin = await direction(here)
  const maths = await material("Mathématiques")
  type Departure = { at?: Date; from?: Id; reinstated?: boolean; first_name?: string; anonymized_at?: Date }
  const departed = async (last_name: string, { at = daysAgo(2), from = here, reinstated = false, ...attributes }: Departure = {}) => {
    const user = await teacher({ school: null, last_name, ...attributes })
    await teaches(user, from, [maths])
    await create("teacher_school_departures", {
      teacher_id: user.id,
      school_id: from.id,
      detached_by_id: admin.id,
      detached_at: at,
      ...(reinstated ? { reinstated_by_id: admin.id, reinstated_at: new Date() } : {}),
    })
    return user
  }
  return { here, other, departed }
}

describe("DepartedTeachersQuery", () => {
  it(
    "retirés, rattachés ailleurs depuis ou non ; ni réintégrés, ni revenus, ni anonymisés, ni d'ailleurs",
    inRollback(async () => {
      const { here, other, departed } = await setup()
      const at = new Date("2026-09-28T10:00:00Z")
      const awa = await departed("Koné", { at })
      const elsewhere = await departed("Ailleurs", { first_name: "Yao", at: new Date(at.getTime() - DAY) })
      await attach(elsewhere, other, { primary: true })
      await attach(await departed("Revenu"), here, { primary: true })
      await departed("Reintegre", { reinstated: true })
      await departed("Anonyme", { anonymized_at: new Date() })
      await departed("DeB", { from: other })

      const result = await overview(here)
      expect(result.teachers.map((row) => [row.publicId, row.name, row.detachedAt])).toEqual([
        [awa.public_id, "Awa Koné", at],
        [elsewhere.public_id, "Yao Ailleurs", new Date(at.getTime() - DAY)],
      ])
      expect(result.teachers.map((row) => row.materials.map(({ name }) => name))).toEqual([["Mathématiques"], ["Mathématiques"]])
      expect([result.schoolName, result.schoolActive]).toEqual(["Lycée Moderne de Bouaké", true])
    }),
  )

  it(
    "du plus récent au plus ancien ; sans retrait, une liste vide ; l'établissement inactif est dit",
    inRollback(async () => {
      const { here, other, departed } = await setup()
      await departed("Ancien", { at: daysAgo(5) })
      await departed("Recent", { at: daysAgo(1) })
      expect((await overview(here)).teachers.map(({ name }) => name)).toEqual(["Awa Recent", "Awa Ancien"])
      await update("schools", other.id, { status: "inactive" })
      expect(await overview(other)).toEqual({ schoolName: "Lycée Classique d'Abidjan", schoolActive: false, teachers: [] })
    }),
  )

  it(
    "deux requêtes, quel que soit le nombre de retirés",
    inRollback(async () => {
      const { here, departed } = await setup()
      for (const name of ["Un", "Deux", "Trois"]) await departed(name)
      expect(await countQueries(() => overview(here))).toBeLessThanOrEqual(2)
      expect((await overview(here)).teachers).toHaveLength(3)
    }),
  )
})
