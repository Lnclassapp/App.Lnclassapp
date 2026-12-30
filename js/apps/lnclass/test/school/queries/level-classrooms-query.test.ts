import type { ClassroomsTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { describe, expect, it } from "vitest"
import { LevelClassroomsQuery } from "#server/infrastructure/school/queries/level-classrooms-query.ts"
import { classroom, database, inRollback, level, school, series, YEAR } from "./support.ts"

database()

const block = ({ public_id }: { public_id: string }) => new LevelClassroomsQuery().call({ publicId: public_id, schoolYear: YEAR })

async function setup() {
  const sixth = await level("6ème", 1, { cycle: "first" })
  const final = await level("Tle", 7)
  await level("2nde", 5)
  const d = await series("D")
  for (const { id } of [d, await series("A1")]) await create("level_series", { level_id: final.id, series_id: id })
  const here = await school()
  const open = (name: string, level_id: number, attributes: Partial<Insertable<ClassroomsTable>> = {}) =>
    classroom({ school_id: here.id, level_id, name, school_year: YEAR, ...attributes })
  const rows = async (of = here) => (await block(of))?.rows ?? []
  const summary = async () => (await rows()).map((row) => [row.key, row.label, row.count, row.lastClassroom?.name ?? null, row.open])
  return { sixth, final, d, here, open, rows, summary }
}

describe("LevelClassroomsQuery", () => {
  it(
    "les couples ouverts dans l'ordre du référentiel, le nombre de classes de l'année et la dernière",
    inRollback(async () => {
      const { sixth, final, d, open, rows, summary } = await setup()
      await open("6ème 2", sixth.id)
      const last = await open("6ème 10", sixth.id)
      await open("6ème 11", sixth.id, { school_year: "2025-2026" })
      await classroom({ level_id: sixth.id, name: "6ème 12", school_year: YEAR })
      await open("Tle D 1", final.id, { series_id: d.id, status: "archived" })
      expect(await summary()).toEqual([
        ["6eme", "6ème", 2, "6ème 10", true],
        ["2nde", "2nde", 0, null, true],
        ["tle-a1", "Tle A1", 0, null, true],
        ["tle-d", "Tle D", 0, null, true],
      ])
      const found = await rows()
      expect(found[0]).toMatchObject({ lastClassroom: { publicId: last.public_id }, levelSlug: "6eme", seriesSlug: null })
      expect(found.at(-1)).toMatchObject({ levelSlug: "tle", seriesSlug: "d" })
    }),
  )

  it(
    "une classe archivée ne compte pas et n'est jamais la dernière",
    inRollback(async () => {
      const { sixth, open, rows } = await setup()
      await open("6ème 1", sixth.id)
      const active = await open("6ème 2", sixth.id)
      await open("6ème 3", sixth.id, { status: "archived" })
      expect((await rows())[0]).toMatchObject({ count: 2, lastClassroom: { name: "6ème 2", publicId: active.public_id } })
    }),
  )

  it(
    "un collège ne voit que le premier cycle",
    inRollback(async () => {
      const { rows } = await setup()
      expect((await rows(await school({ cycle: "first" }))).map(({ key }) => key)).toEqual(["6eme"])
    }),
  )

  it(
    "une classe d'un couple qui n'est plus ouvert a sa ligne, fermée",
    inRollback(async () => {
      const { final, open, summary } = await setup()
      await open("Tle C 1", final.id, { series_id: (await series("C")).id })
      await open("Terminale", final.id)
      expect(await summary()).toEqual([
        ["6eme", "6ème", 0, null, true],
        ["2nde", "2nde", 0, null, true],
        ["tle", "Tle", 1, "Terminale", false],
        ["tle-a1", "Tle A1", 0, null, true],
        ["tle-c", "Tle C", 1, "Tle C 1", false],
        ["tle-d", "Tle D", 0, null, true],
      ])
    }),
  )

  it(
    "le bloc porte l'établissement et son statut",
    inRollback(async () => {
      const draft = await school({ status: "draft" })
      expect(await block(draft)).toMatchObject({ schoolPublicId: draft.public_id, schoolStatus: "draft" })
    }),
  )

  it(
    "un établissement inconnu donne null",
    inRollback(async () => {
      expect(await new LevelClassroomsQuery().call({ publicId: "inconnu" })).toBeNull()
    }),
  )
})
